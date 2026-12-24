// Applies the saved (or system) theme before the first paint to avoid a flash.
// Kept as a separate file so the production CSP does not need 'unsafe-inline'.
(function () {
  try {
    var saved = localStorage.getItem('free-games-theme');
    var dark =
      saved === 'dark' || saved === 'light'
        ? saved === 'dark'
        : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  } catch (error) {
    document.documentElement.dataset.theme = 'light';
  }
})();
