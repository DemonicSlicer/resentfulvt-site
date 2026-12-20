const nav = document.getElementById("links");
const live = (window.SITE_LINKS || []).filter(l => /^https:\/\//.test(l.url));
for (const { name, url } of live) {
  const a = document.createElement("a");
  a.href = url;
  a.textContent = name;
  a.rel = "me noopener";
  nav.append(a);
}
nav.hidden = live.length === 0;
document.getElementById("soon").hidden = live.length > 0;

// The eyes follow the pointer.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const glare = document.querySelector(".glare");
  const pupils = document.querySelectorAll(".pupil");
  addEventListener("pointermove", e => {
    const box = glare.getBoundingClientRect();
    const x = (e.clientX - box.left - box.width / 2) / innerWidth;
    const y = (e.clientY - box.top - box.height / 2) / innerHeight;
    const clamp = v => Math.max(-1, Math.min(1, v * 2));
    pupils.forEach(p => p.style.transform = `translate(${clamp(x) * 45}px, ${clamp(y) * 22}px)`);
  }, { passive: true });
}