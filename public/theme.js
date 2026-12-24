(()=>{
 const key='hr-platform-theme';let theme='light';try{theme=localStorage.getItem(key)==='dark'?'dark':'light';}catch{}
 document.documentElement.dataset.theme=theme;
 // The switch is instant (owner, 2026-10-22: from dark to light and back "feels like buggy" - every part faded to its new colour at its own
 // speed): while it switches nothing fades; two frames later each part's own effects (hover, press) are back.
 const still=document.createElement('style');still.textContent='html.theme-switching *,html.theme-switching *::before,html.theme-switching *::after{transition:none!important}';document.head.appendChild(still);
 function show(value){const root=document.documentElement;root.classList.add('theme-switching');root.dataset.theme=value;void root.offsetWidth;requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.remove('theme-switching')));}
 function apply(value){show(value);try{localStorage.setItem(key,value);}catch{}sync();}
 function sync(){const button=document.getElementById('themeToggle');if(button){const dark=document.documentElement.dataset.theme==='dark';button.setAttribute('aria-pressed',String(dark));button.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');button.title=dark?'Switch to light mode':'Switch to dark mode';button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>':'<path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z"/>')+'</svg>';}}
 document.addEventListener('DOMContentLoaded',()=>{
 document.querySelectorAll('.sidebar .brand-link').forEach(link=>{
  const original=link.querySelector('.sidebar-logo');if(!original)return;
  link.classList.add('brand-original-artwork');
  for(const part of ['name','inc','tagline']){const layer=original.cloneNode(false);layer.removeAttribute('id');layer.alt='';layer.setAttribute('aria-hidden','true');layer.classList.add('logo-white-layer','logo-white-'+part);link.append(layer);}
 });const menu=document.getElementById('profileDropdown');if(!menu)return;const button=document.createElement('button');button.type='button';button.id='themeToggle';button.className='theme-menu-toggle';button.onclick=event=>{event.stopPropagation();apply(document.documentElement.dataset.theme==='dark'?'light':'dark');};const heading=menu.querySelector('.notification-dropdown-title');const row=document.createElement('div');row.className='profile-theme-heading';if(heading){heading.before(row);row.append(heading,button);}else{menu.prepend(row);row.append(button);}sync();});
 window.addEventListener('storage',event=>{if(event.key===key){show(event.newValue==='dark'?'dark':'light');sync();}});
})();
