// No camera data, remote fonts, scripts, or assets load before unlock.
// Interpolate only fixed markup, a server nonce and a re-encoded local view.
type Options = {
  target: string;
  nonce: string;
  remember: boolean;
  retry: number;
  error: boolean;
};

function landscape() {
  // Irregular, overlapping folds of the Blue Ridge. Keep the horizon and its
  // light on the left of a wide screen and above the form on a phone.
  const lines = [
    [
      302, 330, 348, 341, 359, 375, 389, 392, 419, 409, 418, 405, 397, 370, 381, 392, 383, 357, 332, 348,
      366, 326, 297, 278, 312, 321, 315, 349, 324, 296, 300,
    ],
    [
      360, 371, 407, 431, 418, 442, 452, 436, 442, 459, 433, 427, 407, 411, 394, 412, 425, 390, 392, 385,
      364, 377, 362, 358, 365, 332, 346, 359, 370, 365, 349,
    ],
    [
      412, 441, 449, 467, 489, 505, 499, 507, 483, 498, 485, 490, 474, 453, 440, 415, 440, 442, 457, 446,
      426, 410, 402, 433, 410, 408, 380, 364, 397, 405, 376,
    ],
    [
      460, 473, 506, 522, 526, 549, 579, 574, 551, 565, 538, 522, 524, 497, 507, 494, 471, 472, 450, 479,
      460, 476, 457, 429, 437, 418, 452, 449, 425, 417, 411,
    ],
    [
      484, 503, 515, 555, 579, 570, 599, 615, 634, 613, 628, 600, 564, 553, 526, 534, 500, 505, 510, 487,
      510, 499, 508, 486, 480, 476, 500, 490, 473, 465, 432,
    ],
    [
      525, 529, 560, 584, 607, 630, 665, 670, 656, 684, 683, 659, 653, 608, 598, 577, 582, 564, 561, 541,
      548, 558, 545, 536, 506, 546, 540, 526, 515, 482, 467,
    ],
    [
      595, 611, 613, 662, 678, 687, 716, 736, 761, 739, 718, 685, 675, 663, 663, 632, 626, 616, 624, 610,
      604, 605, 586, 570, 571, 556, 549, 538, 510, 505, 504,
    ],
    [
      636, 673, 713, 738, 752, 767, 795, 817, 839, 806, 769, 763, 753, 727, 707, 714, 697, 686, 679, 663,
      663, 648, 645, 624, 612, 625, 597, 572, 558, 536, 527,
    ],
  ];
  const colors = [
    "#9a9990",
    "#778d8c",
    "#507785",
    "#355e70",
    "#214758",
    "#153443",
    "#102732",
    "#0a1922",
  ];
  const range = lines
    .map((points, i) => {
      let d = "M0 " + points[0];
      for (let x = 12; x <= 1440; x += 12) {
        const left = Math.min(29, Math.floor(x / 48));
        const y = points[left] + (points[left + 1] - points[left]) * (x / 48 - left);
        const detail = Math.sin(x * 1.8 + i) * 2.6 + Math.sin(x * 0.41 - i) * 2.2;
        d += "L" + x + " " + Math.round(y + detail);
      }
      return `<path fill="${colors[i]}" d="${d}V900H0Z"/>`;
    })
    .join("");
  const specks = Array.from(
    { length: 75 },
    (_, i) =>
      `<circle cx="${((i * 139.2) % 1440).toFixed()}" cy="${(Math.sin(i * 5.77) * 119 + 131).toFixed()}" r="${0.45 + (i % 4) * 0.2}" opacity="${0.3 + (i % 6) * 0.08}"/>`,
  ).join("");
  return `<div class="scene" aria-hidden="true">
    <div class="sun"></div>
    <svg viewBox="0 0 1440 900" preserveAspectRatio="none">
      <g fill="#e9faff">${specks}</g>
      ${range}
      <path d="M0 678Q73 719 161 780T382 868L495 900H0ZM1440 519Q1350 571 1280 635T1051 776L856 900H1440Z" fill="#07151c"/>
    </svg></div>`;
}
const view = landscape();

export function renderDoor({ nonce, target, remember, error, retry }: Options) {
  const q = new URL(target, "https://example.invalid").searchParams;
  const action =
    target.startsWith("/screen") || q.has("camera")
      ? "View camera"
      : q.get("view") === "map"
        ? "Open map"
        : "Open camera wall";
  const issue = retry
    ? "Too many attempts. Try again in " + retry + (retry === 1 ? " second." : " seconds.")
    : error
      ? "Incorrect password. Try again."
      : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0c1922">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>Asheville Live</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 60' fill='%2368e5c4'%3E%3Crect width='60' height='60' rx='14' fill='%2310171b'/%3E%3Cpath d='M4 41 22 18 31 29 38 21 55 41H46L38 31 31 40 22 29 13 41Z'/%3E%3Ccircle cx='46' cy='15' r='3.5'/%3E%3C/svg%3E">
<style nonce="${nonce}">
:root{color-scheme:dark;--mint:#68e5c4;--sun-x:28%;--sun-y:39%}
*{box-sizing:border-box}
body{margin:0;position:relative;isolation:isolate;background:#07151c;color:#f6fafb;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;-webkit-font-smoothing:antialiased}
.scene,.scene svg,.scene:after{position:absolute;inset:0;width:100%;height:100%}
.scene{overflow:hidden;z-index:-1;background:radial-gradient(ellipse 42% 23% at var(--sun-x) 47%,#ffcb91 1%,#fdb3928f 39%,transparent 100%),linear-gradient(#081621 0%,#174052 26%,#66929a 40%,#c0af97 49%,#0a1922 77%)}
.scene:after{content:"";background:radial-gradient(ellipse 55% 36% at var(--sun-x) var(--sun-y),#ffbf7c40,transparent 64%),linear-gradient(0deg,#060e14 0%,transparent 28%),linear-gradient(95deg,transparent 32%,#07121a77)}
.sun{position:absolute;top:var(--sun-y);left:var(--sun-x);width:clamp(64px,6vw,110px);aspect-ratio:1;background:#fff6d2;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 55px #ffe0a483,0 0 180px 45px #ffbd7761}
main{min-height:100vh;min-height:100svh;display:flex;flex-direction:column;align-items:flex-end;justify-content:center;padding:64px clamp(56px,13vw,320px)}
article{width:min(100%,410px);padding:36px 35px 34px;border:1px solid #ffffff24;border-radius:24px;background:linear-gradient(140deg,#15232afc,#0f171dfd 72%);box-shadow:0 22px 90px #020a1259}
h1,button,.remember{display:flex;align-items:center}
h1{margin:0 0 28px;font-size:clamp(25px,3vw,30px);letter-spacing:-1.25px;line-height:1.2}
h1 svg{color:var(--mint);width:47px;margin-right:10px}
h1 span{color:var(--mint);margin-left:.2em}
label{font-size:14px;font-weight:560}
button,input{font:inherit;touch-action:manipulation}
button,.remember,input[type=checkbox]{cursor:pointer}
button{border:0;justify-content:center;background:none;padding:0;color:inherit}
.row{position:relative;margin:8px 0 0}
#password{background:#091218;border:1px solid #41525b;border-radius:11px;font-size:16px;width:100%;height:52px;padding:0 50px 0 14px}
#password[aria-invalid=true]{border-color:#fcaa8e}
#toggle{position:absolute;right:4px;top:4px;width:44px;height:44px;color:#adbec8;border-radius:8px}
#toggle:hover{color:white;background:#20303b}
#toggle[aria-pressed=false] path:last-child{display:none}
button:focus-visible,input:focus-visible{outline:2px solid var(--mint);outline-offset:3px}
.remember{margin:18px 0 25px;gap:10px;font-weight:450;color:#d5dfe2;min-height:24px;width:fit-content}
input[type=checkbox]{margin:0;width:17px;height:17px;accent-color:var(--mint)}
#issue{font-size:14px;color:#ffb59f;margin:10px 0 0}
#submit{height:50px;width:100%;border-radius:11px;font-weight:650;background:var(--mint);color:#092921;gap:10px;font-size:16px;letter-spacing:-.28px}
#submit:hover{background:#87f2d6}
[hidden]{display:none}
@media(max-width:950px){main{padding-inline:6vw}}
@media(max-width:730px){:root{--sun-x:32%;--sun-y:36%}
.scene{height:clamp(355px,54svh,640px);background:radial-gradient(ellipse 53% 35% at var(--sun-x) 48%,#ffc88b,transparent 88%),linear-gradient(#081621,#225269 33%,#66929a 40%,#c0af97 49%,#0a1922 79%)}
.scene{mask-image:linear-gradient(black 77%,transparent 100%)}.scene svg{width:160%;left:-13%}.sun{width:53px}
main{align-items:center;justify-content:flex-start;padding:clamp(116px,35svh,355px) 18px 32px}
article{padding:29px 24px 26px;border-radius:20px}
h1{margin-bottom:24px}h1 svg{width:41px}}
@media(max-height:575px){main{padding-top:clamp(154px,32svh,184px);padding-bottom:18px}}
@media(max-height:500px),(min-width:731px) and (max-height:575px){main{justify-content:center;padding-top:15px;padding-bottom:15px}}
@media(max-width:354px){article{padding:24px 17px}}
</style>
</head>
<body>
${view}
<main>
<article>
<h1><svg viewBox="0 0 54 36" aria-hidden="true" fill="currentColor"><path d="M2 28 19.8 6 29 17.2 35.4 9.2 51.5 28H43L35.4 19 28.4 27.6 19.8 17 10.8 28Z" stroke="currentColor" stroke-linejoin="round" stroke-width="1.5"/><circle cx="44" cy="5" r="3.2"/></svg>Asheville<span>Live</span></h1>
<form method="post" action="/access">
<input type="hidden" name="next" value="${target.replaceAll("&", "&amp;")}">
<label for="password">Password</label>
<div class="row">
<input type="password" id="password" name="password" autocomplete="current-password" enterkeyhint="go" autocapitalize="none" spellcheck="false" required maxlength="128" ${issue ? 'aria-invalid="true" aria-describedby="issue"' : ""}>
<button hidden type="button" id="toggle" aria-pressed="false" aria-label="Show password"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="m3 3 18 18"/></svg></button>
</div>
${issue ? '<p id="issue" role="alert">' + issue + "</p>" : ""}
<label class="remember"><input type="checkbox" name="remember" ${remember ? "checked" : ""}>Remember me for a year</label>
<button id="submit" type="submit">${action} <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
</form>
</article>
</main>
<script nonce="${nonce}">
const toggle=document.getElementById('toggle'), field=document.getElementById('password');
toggle.hidden=false;
toggle.addEventListener('click',()=>{
  const show=field.type==='password';
  field.type=show?'text':'password';
  toggle.setAttribute('aria-pressed',String(show));
  toggle.setAttribute('aria-label',show?'Hide password':'Show password');
});
window.addEventListener('pagehide',()=>{field.value='';});
</script>
</body>
</html>`;
}
