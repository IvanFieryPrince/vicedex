/* Map icons, drawn for ViceDex. Each is [fill colour, SVG shapes in a 32 x 32 box]. */
(function (root) {
  'use strict';
  const D = '#1d0d26';
  const line = 'fill="none" stroke-linecap="round"';
  const ICONS = {
    guns: ['#ffd44d', '<path d="M3 8h26v7H18l-1 5h-5l-1.500 7H4l2-12H3z"/><path ' + line + ' stroke-width="1.800" d="M12.500 15.500v2M7 11.500h17"/>'],
    money: ['#63e08a', '<circle cx="16" cy="16" r="12.500"/><path ' + line + ' d="M20 11.500c-1-1.500-2.500-2-4-2-2.300 0-4 1.200-4 3 0 4.300 8.200 2.500 8.200 7 0 1.900-1.800 3.200-4.200 3.200-1.800 0-3.500-.8-4.400-2.300M16 7v18"/>'],
    vehicles: ['#ffa53a', '<path d="M9 6h14l3.500 8.500L29 17v10h-5v-3H8v3H3V17l2.500-2.500z"/><path fill="' + D + '" stroke-width="1" d="M10.600 9h10.800l2 5.500H8.600z"/><circle cx="8" cy="19.500" r="1.600" fill="#fff" stroke-width="1"/><circle cx="24" cy="19.500" r="1.600" fill="#fff" stroke-width="1"/>'],
    shops: ['#ff86c0', '<path d="M6 11h20l2 17H4z"/><path ' + line + ' d="M11 15V9a5 5 0 0 1 10 0v6"/>'],
    food: ['#ffbd7a', '<path d="M4 13a12 9 0 0 1 24 0z"/><path fill="#8a4a1c" d="M4 13h24v7H4z"/><path d="M4 20h24v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/>'],
    stay: ['#b79bff', '<path d="M3 7h4v8h22v12h-4v-4H7v4H3z"/><path fill="#fff" d="M8.500 10h8v5h-8z"/>'],
    transport: ['#6db6ff', '<path d="M3 7h23a3 3 0 0 1 3 3v14H3z"/><path fill="#fff" stroke-width="1.800" d="M6.500 11h5v5h-5zM14 11h5v5h-5zM21.500 11H29v5h-7.500z"/><circle cx="9.500" cy="24.500" r="3" fill="#fff"/><circle cx="22.500" cy="24.500" r="3" fill="#fff"/>'],
    public: ['#6fe0ea', '<path d="M7 13h18v11H7z"/><path d="M16 3l13 7v3.500H3V10zM3 24h26v4.500H3z"/><path ' + line + ' d="M12.500 14v9M19.500 14v9"/>'],
    leisure: ['#ff8f86', '<path d="M3 8h26v5a3 3 0 0 0 0 6v5H3v-5a3 3 0 0 0 0-6z"/><path fill="#fff" stroke-width="1.600" d="M16 10l1.800 4 4.200.4-3.200 2.800 1 4.200-3.800-2.300-3.800 2.300 1-4.200-3.200-2.800 4.200-.4z"/>'],
    sights: ['#ffe9a8', '<path d="M3 9h7l2-4h8l2 4h7v18H3z"/><circle cx="16" cy="17.500" r="5.500" fill="#fff"/><circle cx="16" cy="17.500" r="1.800" fill="' + D + '" stroke="none"/>'],
    nature: ['#8fd65a', '<path fill="#a8693a" d="M13.500 22h5v7h-5z"/><path d="M16 2.500l7.500 9H20l7 11.500H5l7-11.500H8.500z"/>'],
    industry: ['#c3cad6', '<path d="M3 28V14l7.500 5v-5l7.500 5L19.500 4h6L28 28z"/><path ' + line + ' d="M8 23.500h3M15 23.500h3M22 23.500h1.500"/>'],
    homes: ['#e6c0f2', '<path d="M6 14v14h20V14"/><path d="M16 3L2.500 15.500h27z"/><path fill="' + D + '" stroke-width="1" d="M13 20h6v8h-6z"/>'],
    other: ['#ffffff', '<path d="M16 30C9 21 5.500 17.500 5.500 12.500a10.500 10.500 0 0 1 21 0C26.500 17.500 23 21 16 30z"/><circle cx="16" cy="12.500" r="3.500" fill="' + D + '" stroke="none"/>']
  };
  const svg = k => '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 32 32" aria-hidden="true"><g fill="' + ICONS[k][0] + '" stroke="' + D + '" stroke-width="2.400" stroke-linejoin="round">' + ICONS[k][1] + '</g></svg>';
  root.Icons = { ICONS, svg };
})(self);
