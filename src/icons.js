/* Small inline vector symbols keep controls crisp, including under file://. */
(function () {
  "use strict";
  const paths = {
    play: '<path fill="currentColor" stroke-width="2.8" d="M6.4 3.9Q6.6 2.1 8.2 3L21 11q1.3 1 0 2L8.2 21Q6.5 22 6.4 20Z"/>',
    pause: '<path stroke-width="5" d="M7 5v14M17 5v14"/>',
    sound: '<path fill="currentColor" d="M2 9v6h4l6 5V4L6 9Z"/><path d="M16 8q4 4 0 8M19 4q7 8 0 16"/>',
    mute: '<path fill="currentColor" d="M2 9v6h4l6 5V4L6 9Z"/><path d="m16 9 6 6m0-6-6 6"/>',
    expand: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5" stroke-width="3"/>',
    shrink: '<path d="M8 4v5H3m13-5v5h5M8 20v-5H3m13 5v-5h5" stroke-width="3"/>',
    help: '<path stroke-width="3.8" d="M6.5 8a5.6 5.6 0 0 1 11-1c.4 4.5-5.7 4.2-5.7 8M12 20v.2"/>',
    chevron: '<path d="m9 5 7 7-7 7" stroke-width="3"/>',
    map: '<path fill="#ffdf86" d="M2 5.5 8 3l8 2.5L22 3v15.5L16 21l-8-2.5L2 21Z"/><path d="M8 3v15.5M16 5.5V21"/><path fill="#dc5643" d="M13 8a3.7 3.7 0 1 1 7.4 0q0 2-3.7 6Q13 10 13 8Z"/><circle cx="16.7" cy="8" r="1" fill="#fff" stroke="none"/>',
    book: '<path fill="#92d96d" d="M3 3h6q3 0 3 3 0-3 3-3h6v16h-6q-3 0-3 2 0-2-3-2H3Z"/><path d="M12 6v14"/><path d="M6 8h3m-3 4h3m6-4h3m-3 4h3" stroke-width="1.5"/>',
    flag: '<path d="M5 3v19"/><path fill="#ed5847" d="M6 4c5-5 10 5 15 0v11c-6 4-10-5-15 0Z"/>',
    heart:
      '<path fill="currentColor" stroke="#722d28" stroke-width="1.7" d="M12 21C2 14 1 11 1 7c0-5 7-8 11-2 4-6 11-3 11 2 0 4-1 7-11 14Z"/><path stroke="#fff7ce" opacity=".9" stroke-width="2.3" d="M5 8q0-2 2-2"/>',
    leaf: '<path fill="#b3ea47" d="M4 20c-5-16 6-14 16-18 1 12-3 20-16 18Z"/><path d="M2 22 15 9"/>',
    shovel:
      '<g transform="rotate(42 12 12)"><path d="M12 7v9" stroke-width="5"/><path d="M12 6v9" stroke="#cf8542" stroke-width="2.5"/><path fill="#ef9e45" d="M7 2h10Q17 8 12 8T7 2Z"/><path fill="#c3e1e2" d="M5.5 13h13q1.3 7-6.5 10-7.7-3-6.5-10Z"/><path d="M12 14v4" stroke-width="1.5"/></g>',
    bin: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    bolt: '<path fill="#ffe45a" stroke="#7f3913" stroke-width="1.2" d="M13 1 3 14h7l-1 9L21 9h-8l3-8Z"/><path stroke="#fff8c3" stroke-width="1.6" d="m8 11 5-7"/>',
    close: '<path d="M5 5l14 14m0-14L5 19" stroke-width="4"/>',
    retry: '<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7" stroke-width="3"/>',
    home: '<path d="m2 11 10-9 10 9M5 9v12h5v-7h4v7h5V9" stroke-width="2.8"/>',
    star: '<path fill="currentColor" d="m12 2 3 6.5 7 1-5.2 5.1 1.1 7-5.9-3.4-6 3.4 1.2-7L2 9.5l7-1Z" stroke="#8b4d1f" stroke-width="1.5"/><path d="m9 11 1.5-.3L12 8" stroke="#fff8c2" stroke-width="1.6"/>',
    link: '<path d="m8 10-3 3a4.25 4.25 0 1 0 6 6l3-3M10 8l3-3a4.25 4.25 0 1 1 6 6l-3 3m-7 1 6-6" stroke-width="3"/>',
    check: '<path d="m4 12 5 5L20 6" stroke-width="3.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
  };
  function icon(id) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (paths[id] || "") +
      "</svg>"
    );
  }
  window.GardenIcon = icon;
  document.querySelectorAll("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
})();
