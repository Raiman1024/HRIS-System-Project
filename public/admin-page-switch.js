// Admin modules on computers: the banner stays while the page changes (admin-page-switch.css). A page that is scrolled
// has its banner up out of place, and held on to it would slide in from there, so it joins the fade with the rest.
(() => {
  const mark = () => document.documentElement.classList.toggle('admin-switch-scrolled', scrollY > 1);
  addEventListener('pageswap', mark);
  addEventListener('pagereveal', mark);
})();
