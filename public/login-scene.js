// The sign-in page's 3D picture (login.html; owner 2026-12-03 asked for a set-up like an example sign-in page and picked
// "blocks with HR icons"): stacks of navy and blue boxes seen at an angle, a few glowing teal boxes on top carrying HR
// icons - a clock, a calendar, a peso sign and a person. Drawn once as SVG when the page opens (no picture to download, no
// timer). login.css lets the stacks drop into place, back rows first, then the teal boxes float gently, unless the device
// asks for less motion.
// Since 2026-12-04 it also draws on the admin Overview's hero (admin-dashboard.html, a host marked data-hr-scene; its
// motion is in admin-overview-web.css): the same picture in every host, each with its own glow.
(function () {
  var hosts = document.querySelectorAll('#loginScene, [data-hr-scene]');
  for (var n = 0; n < hosts.length; n++) draw(hosts[n], n ? 'loginGlow' + n : 'loginGlow');

  function draw(host, glowId) {
    var N = 9;           // cells per side
    var W = 64;          // a cell's width on screen; it shows half as deep
    var STEP = 30;       // one box's height on screen
    var GAP = 0.07;      // the gap around each stack, in cells

    // The same field every time (a fixed seed)
    var seed = 23;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

    // The teal boxes (each sits on top of its stack) and their icons: 24 x 24 drawings, laid on the box's top
    var TEAL = { '1,5': 'clock', '5,3': 'calendar', '4,7': 'peso', '2,2': 'person' };
    var ICONS = {
      clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18ZM12 7v5.5l3.5 2',
      calendar: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-11A2.5 2.5 0 0 1 6.5 5ZM4 10h16M8.5 3v4M15.5 3v4',
      peso: 'M8.5 21V4h5a4.5 4.5 0 0 1 0 9h-5M5.5 7h13M5.5 10h13',
      person: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8ZM4.5 21a7.5 7.5 0 0 1 15 0'
    };

    // Stack heights (in boxes): one to three, taller towards the back, a few empty cells; the stacks just in front of a teal
    // box stay lower so its top shows
    var height = [];
    for (var i = 0; i < N; i++) {
      height.push([]);
      for (var j = 0; j < N; j++) height[i].push(rand() < 0.16 ? 0 : 1 + Math.floor(rand() * 1.9) + (i + j < 5 ? 1 : 0));
    }
    Object.keys(TEAL).forEach(function (key) {
      var p = key.split(',').map(Number), top = 3;
      height[p[0]][p[1]] = top;
      [[1, 0, top - 1], [0, 1, top - 1], [1, 1, top - 1], [2, 2, top], [2, 1, top], [1, 2, top], [2, 0, top], [0, 2, top]].forEach(function (n) {
        var a = p[0] + n[0], b = p[1] + n[1];
        if (a < N && b < N && !TEAL[a + ',' + b]) height[a][b] = Math.min(height[a][b], n[2]);
      });
    });

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function at(x, y, z) {
      var sx = (x - y) * W / 2, sy = (x + y) * W / 4 - z * STEP;
      if (sx < minX) minX = sx; if (sx > maxX) maxX = sx; if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
      return sx.toFixed(1) + ',' + sy.toFixed(1);
    }
    function face(points, fill, stroke) {
      return '<polygon points="' + points.join(' ') + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1" stroke-linejoin="round"/>';
    }
    // A box (or a stack of boxes) from height z0 to z1: its two front sides, then the seams between the boxes
    function sides(x0, x1, y0, y1, z0, z1, c) {
      var s = face([at(x0, y1, z1), at(x1, y1, z1), at(x1, y1, z0), at(x0, y1, z0)], c.left, c.edge) +
        face([at(x1, y0, z1), at(x1, y1, z1), at(x1, y1, z0), at(x1, y0, z0)], c.right, c.edge);
      for (var z = z0 + 1; z < z1; z++) {
        s += '<path d="M' + at(x0, y1, z) + 'L' + at(x1, y1, z) + 'L' + at(x1, y0, z) + '" fill="none" stroke="rgba(6,16,38,.55)" stroke-width="2"/>' +
          '<path d="M' + at(x0, y1, z - 0.04) + 'L' + at(x1, y1, z - 0.04) + 'L' + at(x1, y0, z - 0.04) + '" fill="none" stroke="rgba(140,185,255,.16)" stroke-width="1"/>';
      }
      return s;
    }
    function top(x0, x1, y0, y1, z, c) {
      return face([at(x0, y0, z), at(x1, y0, z), at(x1, y1, z), at(x0, y1, z)], c.top, c.edge);
    }

    // The floor: a faint grid wider than the field
    var floor = '';
    for (var k = -2; k <= N + 2; k++) {
      floor += '<path d="M' + at(k, -2, 0) + 'L' + at(k, N + 2, 0) + 'M' + at(-2, k, 0) + 'L' + at(N + 2, k, 0) + '"/>';
    }

    var NAVY = { left: '#1d437f', right: '#15335f', edge: 'rgba(125,180,255,.22)' };
    var TOPS = ['#2a5aa0', '#2c5ea6', '#27559a'];
    var TEALBOX = { top: '#5eead4', left: '#2dd4bf', right: '#12a596', edge: 'rgba(255,255,255,.5)' };

    // The stacks, back to front
    var cells = [];
    for (var a = 0; a < N; a++) for (var b = 0; b < N; b++) if (height[a][b]) cells.push([a, b]);
    cells.sort(function (p, q) { return (p[0] + p[1]) - (q[0] + q[1]) || p[0] - q[0]; });
    var stacks = cells.map(function (c) {
      var x0 = c[0] + GAP, x1 = c[0] + 1 - GAP, y0 = c[1] + GAP, y1 = c[1] + 1 - GAP, h = height[c[0]][c[1]];
      var icon = TEAL[c[0] + ',' + c[1]], shape;
      if (icon) {
        // navy boxes below, the teal box on top with its icon lying on it, facing the viewer: the icon's 24 x 24 box turned
        // to the view, so on screen it is only squashed to half its height, and kept inside the top's diamond
        var centre = at((x0 + x1) / 2, (y0 + y1) / 2, h).split(',').map(Number);
        var k2 = 0.96 * (x1 - x0) / Math.SQRT2 / 24, sxk = k2 * W / Math.SQRT2, syk = k2 * W / (2 * Math.SQRT2);
        // The teal box and its icon float (login.css; owner 2026-12-03 picked "float gently"): the stack's own top and the
        // box's shadow on it are drawn underneath, so they show when the box lifts. Each box keeps its own pace.
        var inset = (x1 - x0) * 0.12, n = Object.keys(TEAL).indexOf(c[0] + ',' + c[1]);
        shape = sides(x0, x1, y0, y1, 0, h - 1, NAVY) + top(x0, x1, y0, y1, h - 1, { top: TOPS[0], edge: NAVY.edge }) +
          face([at(x0 + inset, y0 + inset, h - 1), at(x1 - inset, y0 + inset, h - 1), at(x1 - inset, y1 - inset, h - 1), at(x0 + inset, y1 - inset, h - 1)], 'rgba(4,12,30,.55)', 'none') +
          '<g class="login-float" style="--fl:' + [1.7, 1.9, 1.6, 1.8][n] + 's;--fd:' + ((c[0] + c[1]) * 34 + 1100 + [0, 650, 1250, 350][n]) + 'ms">' +
          '<g filter="url(#' + glowId + ')">' + sides(x0, x1, y0, y1, h - 1, h, TEALBOX) + top(x0, x1, y0, y1, h, TEALBOX) + '</g>' +
          '<path d="' + ICONS[icon] + '" fill="none" stroke="#073b3c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="matrix(' +
          [sxk, 0, 0, syk, centre[0] - 12 * sxk, centre[1] - 12 * syk].map(function (v) { return v.toFixed(3); }).join(' ') + ')"/></g>';
      } else {
        var colours = { top: TOPS[(c[0] * 7 + c[1] * 3) % 3], left: NAVY.left, right: NAVY.right, edge: NAVY.edge };
        // a lighter band across the top box, like tape
        var ym = (y0 + y1) / 2;
        shape = sides(x0, x1, y0, y1, 0, h, colours) + top(x0, x1, y0, y1, h, colours) +
          '<path d="M' + at(x0, ym, h) + 'L' + at(x1, ym, h) + 'L' + at(x1, ym, h - 0.3) + '" fill="none" stroke="rgba(150,195,255,.3)" stroke-width="4" stroke-linejoin="round"/>';
      }
      var delay = (c[0] + c[1]) * 34 + (icon ? 240 : 0);
      return '<g class="login-block' + (icon ? ' login-block-teal' : '') + '" style="--d:' + delay + 'ms">' + shape + '</g>';
    }).join('');

    var pad = 30;
    host.innerHTML =
      '<svg viewBox="' + [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2].map(function (v) { return v.toFixed(1); }).join(' ') + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
      '<defs><filter id="' + glowId + '" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur"/>' +
      '<feColorMatrix in="blur" type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.83  0 0 0 0 0.75  0 0 0 0.85 0" result="glow"/><feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' +
      '<g class="login-floor" fill="none" stroke="rgba(96,165,250,.12)" stroke-width="1">' + floor + '</g>' + stacks + '</svg>';
  }
})();
