/* The Vault — a client-side "what this page can see about you" scanner.
   Everything runs in the visitor's own browser and is shown only to them.
   Nothing is sent to the site owner or any server. The only outbound calls
   are to keyless public IP-lookup services (which hand the visitor their OWN
   IP) and to a public STUN server for the WebRTC-leak demonstration. */

(() => {
  let done = false;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const HOT = "\u0000hot\u0000"; // sentinel => render the red "exposed" tag
  const fpParts = [];

  const cyrb53 = (str, seed = 0) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
  };
  const mm = q => { try { return matchMedia(q).matches; } catch { return false; } };

  function card(title, note) {
    const el = document.createElement("section");
    el.className = "card";
    el.innerHTML = `<h3>${esc(title)}</h3><dl></dl>` +
      (note ? `<details class="hide"><summary>How to hide it</summary><div>${note}</div></details>` : "");
    document.getElementById("scan").append(el);
    const dl = el.querySelector("dl");
    el.clear = () => { dl.innerHTML = ""; };
    el.row = (label, value, hot = false) => {
      const empty = value === undefined || value === null || value === "";
      const v = empty ? "\u2014" : (value === HOT ? `<span class="hot">exposed</span>` : esc(value));
      dl.insertAdjacentHTML("beforeend", `<dt>${esc(label)}</dt><dd class="${hot && !empty ? "hotrow" : ""}">${v}</dd>`);
    };
    return el;
  }

  async function run() {
    if (done) return;
    done = true;
    document.getElementById("scan").innerHTML = "";

    // ---------- NETWORK & IP ----------
    const net = card("Network & location (from your IP)",
      "A <b>VPN</b> or <b>Tor</b> swaps this for the server's IP and city. On mobile data it's already vague. Even so it's only ever ISP-area accurate, not your doorstep.");
    net.row("IP lookup", "checking\u2026");
    (async () => {
      let d = null, src = "";
      for (const [name, url, map] of [
        ["ipapi.co", "https://ipapi.co/json/", j => j],
        ["ipwho.is", "https://ipwho.is/", j => ({ ip: j.ip, city: j.city, region: j.region, country_name: j.country, postal: j.postal, latitude: j.latitude, longitude: j.longitude, org: j.connection?.org, asn: j.connection?.asn, timezone: j.timezone?.id })],
      ]) {
        try { const r = await fetch(url); const j = await r.json(); if (j && (j.ip || j.success)) { d = map(j); src = name; break; } } catch {}
      }
      net.clear();
      if (!d) { net.row("IP lookup", "blocked — an ad/privacy blocker stopped it (good sign)"); return; }
      net.row("Public IP", d.ip, true);
      net.row("City / area", [d.city, d.region].filter(Boolean).join(", "), true);
      net.row("Country", d.country_name || d.country, true);
      net.row("Postal area", d.postal, true);
      net.row("Approx. coordinates", d.latitude && d.longitude ? `${d.latitude}, ${d.longitude}` : "", true);
      net.row("Internet provider", d.org);
      net.row("Network (ASN)", d.asn);
      const itz = d.timezone, btz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      net.row("Timezone (by IP)", itz);
      if (itz && btz && itz !== btz) net.row("VPN hint", `clock says ${btz}, IP says ${itz} — a mismatch usually means a VPN`, true);
      try {
        const pr = await (await fetch("https://freeipapi.com/api/json")).json();
        if (pr && "isProxy" in pr) net.row("IP flagged as", pr.isProxy ? "VPN / proxy / hosting" : "residential (normal home IP)", pr.isProxy);
      } catch {}
      net.row("Source", src);
      fpParts.push("ip:" + (d.asn || d.org || ""));
    })();

    // ---------- WEBRTC LEAK ----------
    const rtc = card("WebRTC leak (can slip past a VPN)",
      "<b>Firefox:</b> set <code>media.peerconnection.enabled</code> = false in about:config. <b>Chrome:</b> uBlock Origin can block it. <b>Brave:</b> blocked by default.");
    rtc.row("Probing\u2026", "");
    try {
      const ips = new Set();
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pc.createDataChannel("x");
      pc.onicecandidate = e => {
        if (!e.candidate) return;
        const m = e.candidate.candidate.match(/([0-9a-f]{1,4}(:[0-9a-f]{1,4}){7}|(\d{1,3}\.){3}\d{1,3}|[0-9a-f-]+\.local)/i);
        if (m) ips.add(m[0]);
      };
      await pc.setLocalDescription(await pc.createOffer());
      setTimeout(() => {
        pc.close(); rtc.clear();
        if (!ips.size) { rtc.row("Result", "no IP leaked — blocked or disabled (good)"); return; }
        ips.forEach(ip => {
          const masked = /\.local$/.test(ip);
          const localLan = masked || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80)/i.test(ip);
          rtc.row(localLan ? "Local / LAN address" : "Public IP via WebRTC", masked ? ip + " (mDNS-masked)" : ip, !localLan);
        });
        fpParts.push("rtc:" + ips.size);
      }, 1300);
    } catch { rtc.clear(); rtc.row("WebRTC", "not available"); }

    // ---------- BROWSER / SYSTEM / HARDWARE ----------
    const n = navigator;
    const br = card("Browser, system & hardware",
      "Stay on a mainstream browser with default settings to blend in. Firefox's <code>privacy.resistFingerprinting</code> and the Tor Browser spoof most of this.");
    br.row("User-agent", n.userAgent, true);
    br.row("Platform", n.platform);
    br.row("Languages", (n.languages || [n.language]).join(", "), true);
    br.row("CPU cores", n.hardwareConcurrency, true);
    br.row("Device memory (GB)", n.deviceMemory, true);
    br.row("Touch points", n.maxTouchPoints);
    br.row("Cookies enabled", n.cookieEnabled ? HOT : "no");
    br.row("Do Not Track", n.doNotTrack || "not set");
    br.row("Global Privacy Control", n.globalPrivacyControl ? "on" : "off");
    fpParts.push("ua:" + n.userAgent, "cores:" + n.hardwareConcurrency, "mem:" + n.deviceMemory);
    if (n.userAgentData?.getHighEntropyValues) {
      try {
        const h = await n.userAgentData.getHighEntropyValues(["platform", "platformVersion", "architecture", "bitness", "model", "fullVersionList"]);
        br.row("Operating system", [h.platform, h.platformVersion].filter(Boolean).join(" "), true);
        br.row("CPU architecture", [h.architecture, h.bitness && h.bitness + "-bit"].filter(Boolean).join(" "));
        if (h.model) br.row("Device model", h.model, true);
        br.row("Exact browser build", (h.fullVersionList || []).map(x => `${x.brand} ${x.version}`).join(", "));
        fpParts.push("os:" + h.platform + h.platformVersion + h.architecture + h.model);
      } catch {}
    }

    // ---------- FINGERPRINT ----------
    const fp = card("Silent fingerprint (follows you across sites)",
      "The dangerous one: no permission, no cookie, yet it re-identifies you elsewhere. Tor Browser and Firefox resistFingerprinting randomise canvas/WebGL/audio; CanvasBlocker adds noise.");
    try {
      const c = document.createElement("canvas"); c.width = 240; c.height = 60;
      const g = c.getContext("2d");
      g.textBaseline = "top"; g.font = "16px Arial";
      g.fillStyle = "#f60"; g.fillRect(10, 10, 120, 30);
      g.fillStyle = "#069"; g.fillText("ResentfulVT \u26a1 leak", 12, 14);
      g.fillStyle = "rgba(102,0,120,.7)"; g.fillText("ResentfulVT \u26a1 leak", 14, 16);
      const hsh = cyrb53(c.toDataURL());
      fp.row("Canvas fingerprint", hsh, true); fpParts.push("canvas:" + hsh);
    } catch { fp.row("Canvas", "blocked (good)"); }
    try {
      const gl = document.createElement("canvas").getContext("webgl");
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      fp.row("Graphics card (GPU)", dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), true);
      fp.row("GPU vendor", dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR));
      fpParts.push("gpu:" + (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ""));
    } catch { fp.row("WebGL", "blocked (good)"); }
    try {
      const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const ac = new Ctx(1, 5000, 44100);
      const osc = ac.createOscillator(); osc.type = "triangle"; osc.frequency.value = 10000;
      const comp = ac.createDynamicsCompressor();
      osc.connect(comp); comp.connect(ac.destination); osc.start(0);
      const buf = await ac.startRendering();
      let sum = 0; const data = buf.getChannelData(0);
      for (let i = 4000; i < 5000; i++) sum += Math.abs(data[i]);
      const hsh = cyrb53(sum.toString());
      fp.row("Audio fingerprint", hsh, true); fpParts.push("audio:" + hsh);
    } catch { fp.row("Audio", "blocked (good)"); }
    try {
      const base = ["monospace", "sans-serif", "serif"];
      const probe = ["Arial", "Calibri", "Cambria", "Comic Sans MS", "Consolas", "Courier New", "Georgia", "Helvetica", "Impact", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana", "Menlo", "Monaco", "Roboto", "Ubuntu", "Noto Sans", "Gill Sans", "Palatino", "Garamond", "Candara", "Century Gothic", "Lucida Console", "MS Gothic"];
      const span = document.createElement("span");
      span.style.cssText = "position:absolute;left:-9999px;top:-9999px;font-size:72px";
      span.textContent = "mmmmmmmmmmlli";
      document.body.append(span);
      const measure = font => { span.style.fontFamily = font; return span.offsetWidth + "x" + span.offsetHeight; };
      const def = {}; base.forEach(b => def[b] = measure(b));
      const found = probe.filter(p => base.some(b => measure(`'${p}',${b}`) !== def[b]));
      span.remove();
      fp.row("Installed fonts found", `${found.length}: ${found.join(", ")}`, true);
      fpParts.push("fonts:" + found.join(","));
    } catch { fp.row("Fonts", "blocked"); }
    setTimeout(() => {
      const id = cyrb53(fpParts.join("|"));
      fp.insertAdjacentHTML("beforeend",
        `<div class="fpid"><span>Your combined fingerprint</span><b>${esc(id)}</b><small>A site can recognise this on your next visit, and on other sites, with no cookie and no login.</small></div>`);
    }, 1800);

    // ---------- DEVICE CAPABILITIES & SENSORS ----------
    const cap = card("Device capabilities & sensors",
      "Most of this can't be hidden without breaking websites. The Tor Browser reports a plain, generic set so you don't stand out.");
    try {
      const dev = await navigator.mediaDevices?.enumerateDevices?.();
      if (dev) {
        const c = k => dev.filter(x => x.kind === k).length;
        cap.row("Cameras", c("videoinput"), true);
        cap.row("Microphones", c("audioinput"), true);
        cap.row("Speakers", c("audiooutput"));
        cap.row("Device names", dev.some(x => x.label) ? "visible — you've granted camera/mic before" : "hidden until you grant access");
      }
    } catch {}
    cap.row("Input type", mm("(pointer: fine)") ? "mouse / precise" : mm("(pointer: coarse)") ? "touchscreen" : "unknown", true);
    cap.row("Can hover", mm("(hover: hover)") ? "yes (mouse)" : "no (touch)");
    cap.row("Gamepads connected", (navigator.getGamepads?.() || []).filter(Boolean).length);
    ["bluetooth", "usb", "hid", "serial"].forEach(x => { if (x in navigator) cap.row(x.toUpperCase() + " access", "this browser can request your devices"); });
    cap.row("Can vibrate your phone", "vibrate" in navigator ? HOT : "no");
    if ("vibrate" in navigator) {
      const vb = document.createElement("button"); vb.className = "gps-btn"; vb.type = "button"; vb.textContent = "Buzz my phone";
      vb.addEventListener("click", () => navigator.vibrate([120, 60, 160]));
      cap.append(vb);
    }
    try {
      const hz = await new Promise(res => {
        let k = 0, t0 = performance.now(); const deltas = [];
        const to = setTimeout(() => res(null), 1000); // never hang if rAF is paused (hidden tab)
        (function f(t) {
          if (k++) deltas.push(t - t0); t0 = t;
          if (k < 16) requestAnimationFrame(f);
          else { clearTimeout(to); deltas.sort((a, b) => a - b); res(Math.round(1000 / deltas[deltas.length >> 1])); }
        })(performance.now());
      });
      if (hz && hz > 0 && hz < 1000) { cap.row("Screen refresh rate", hz + " Hz", true); fpParts.push("hz:" + hz); }
    } catch {}
    try {
      let voices = speechSynthesis.getVoices();
      if (!voices.length) await new Promise(r => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 600); });
      voices = speechSynthesis.getVoices();
      if (voices.length) { cap.row("Installed voices", `${voices.length} (e.g. ${voices.slice(0, 3).map(v => v.name).join(", ")})`, true); fpParts.push("voices:" + voices.length); }
    } catch {}
    try {
      const map = await navigator.keyboard?.getLayoutMap?.();
      if (map) { const q = map.get("KeyQ"); cap.row("Keyboard layout", `Q key types "${q}" (${q === "a" ? "AZERTY" : "QWERTY-style"})`); }
    } catch {}

    // ---------- CONNECTION & BATTERY ----------
    const con = card("Connection & battery", "Minor on their own, but they still narrow you down. A VPN hides the network type.");
    const cn = n.connection || n.webkitConnection;
    if (cn) { con.row("Connection type", cn.effectiveType, true); con.row("Downlink (Mbps)", cn.downlink); con.row("Latency (ms)", cn.rtt); con.row("Data saver", cn.saveData ? "on" : "off"); }
    else con.row("Network info", "not exposed by this browser");
    if (n.getBattery) { try { const bat = await n.getBattery(); con.row("Battery level", Math.round(bat.level * 100) + "%", true); con.row("Charging", bat.charging ? "yes" : "no"); } catch {} }
    try { const q = await navigator.storage?.estimate?.(); if (q?.quota) con.row("Storage available", Math.round(q.quota / 1048576) + " MB"); } catch {}

    // ---------- PRIVACY SIGNALS (no permission) ----------
    const pv = card("Privacy signals (no permission needed)",
      "All passive — no prompt, no cookie. A site reads these the instant you land.");
    pv.row("Automated / bot browser", navigator.webdriver ? HOT : "no");
    pv.row("You arrived from", document.referrer || "typed, bookmarked or hidden", !!document.referrer);
    try {
      const bait = document.createElement("div");
      bait.className = "adsbox ad-banner ads advertisement pub_300x250 sponsored";
      bait.style.cssText = "position:absolute;left:-9999px;top:-9999px;height:12px;width:12px";
      document.body.append(bait);
      await new Promise(r => setTimeout(r, 140));
      const blocked = bait.offsetHeight === 0 || bait.clientHeight === 0 || getComputedStyle(bait).display === "none";
      bait.remove();
      pv.row("Ad / tracker blocker", blocked ? "detected — a site can tell you block ads" : "none detected", true);
    } catch {}
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.quota != null) { const gb = est.quota / 1073741824; pv.row("Private / incognito mode", gb < 1.3 ? "likely YES (storage is restricted)" : "likely no", gb < 1.3); }
    } catch {}
    const prefs = [
      ["reduced motion", "(prefers-reduced-motion: reduce)"],
      ["high contrast", "(prefers-contrast: more)"],
      ["forced colours", "(forced-colors: active)"],
      ["inverted colours", "(inverted-colors: inverted)"],
      ["reduced transparency", "(prefers-reduced-transparency: reduce)"],
    ].filter(([, q]) => mm(q)).map(([nn]) => nn);
    pv.row("Accessibility settings", prefs.length ? prefs.join(", ") + " — can hint at a disability" : "none detected", prefs.length > 0);

    // ---------- TIME & LOCALE ----------
    const tm = card("Time & locale", "The Tor Browser forces UTC and en-US so everyone matches.");
    const io = Intl.DateTimeFormat().resolvedOptions();
    tm.row("Timezone", io.timeZone, true);
    tm.row("Local time", new Date().toString());
    tm.row("Locale", io.locale);
    tm.row("Calendar / numbers", `${io.calendar} / ${io.numberingSystem}`);
    fpParts.push("tz:" + io.timeZone);
  }

  window.runVault = run;
})();
