// The roads. Each one takes its light from one of the reference pictures.
// turns: [length in metres, radius in metres (+ right, - left, 0 straight), slope]
// wild: the same road without an end. tight: its sharpest radius, once it has become hard; link: how many bends may follow each other without a straight
export const COURSES = [
  // a mountain village on the morning after the first snow
  { id: 'yukiakari', name: 'First Snow', tagline: 'Snow Run', say: 'A quiet village under fresh snow.', seed: 52, gap: 80, wet: .42, sunAz: 40, sunEl: 15, par: 163, wild: { tight: 58, link: 2.8 }, snow: 1, lit: .85, homes: 1.25,
    turns: [[140, 0, .055], [90, 140, .06], [80, -110, .06], [100, 0, .07], [80, 85, .065], [60, 0, .065], [90, -72, .065], [80, 100, .065], [110, 0, .07], [80, -62, .065], [70, 74, .065], [50, 0, .065], [100, -95, .065], [130, 0, .07], [80, 60, .06], [60, 0, .065], [90, -66, .065], [90, 120, .065], [80, -88, .065], [90, 0, .07], [100, 73, .065], [70, -111, .065], [110, 0, .07], [80, 69, .065], [60, -81, .065], [50, 0, .065], [100, 91, .065], [130, 0, .07], [80, -59, .06], [50, 0, .065], [90, 73, .065], [100, -122, .065], [70, 87, .065], [100, -142, .06], [70, 103, .06], [90, 0, .07], [90, -88, .065], [60, 0, .065], [110, 0, .055]],
    props: { bush: .50, tree: .16, pine: 1.55, sakura: 0, city: 0, flowers: 0 },
    haze: '#c3d0ec', hazeK: 1 / 430, shade: '#5673bd', light: '#ffe0c0',
    grass: ['#8fa6cf', '#c6d3ea', '#e6edf8', '#ffffff'], asphalt: ['#66708a', '#8791a8', '#a9b2c6'], water: '#28497c', line: '#ff9d2a',
    sky: ['#3a6cba', '#76a3dd', '#bccdf0', '#ffd9c2'], cloud: ['#fff3ea', '#f8dcd8', '#c8cde9', '#97acd8', '#7893cb'], fleck: '#ffdccb', cirrus: '#ffd6c8',
    hills: ['#eef3fc', '#bccbe8', '#8ea6d2', '#6680b6'], sea: ['#5c8cc8', '#f6fbff'], turq: '#8cc0dc', town: .8, woods: ['#4f6a9e', '#b3c3e2', '#f4f7fd'], mist: '#cdd8f0', high: .58, open: .5, flecks: .6, stars: .1, glow: ['#ffe2bc', .4], cloudBase: 2.4, cloudLight: .31, hz: 6, land: [[-1.2, -2.9, -8.2, -12.4], [2.6, 2.4, 7.2, 8.4]] },
  // the night road above the city, after the picture the look of the game was measured against: lamps take turns to light her, and the wheels glow
  { id: 'yozora', name: 'Aurora Drive', tagline: 'Night Ride', say: 'Streetlights above the city.', seed: 88, gap: 80, wet: .46, sunAz: 20, sunEl: 60, par: 163, wild: { tight: 56, link: 3 }, dark: 1, lamps: 1, homes: 0, duskAz: 8, umbra: [.030, .050, .120], snow: 1,
    turns: [[150, 0, .06], [100, -150, .065], [80, 130, .065], [60, 0, .07], [90, -80, .07], [80, 95, .07], [110, 0, .075], [80, -64, .07], [50, 0, .07], [90, 72, .07], [90, -120, .065], [120, 0, .075], [80, 60, .065], [70, -70, .065], [60, 90, .07], [100, 0, .075], [90, -58, .065], [40, 0, .065], [80, 66, .065], [110, -140, .07], [100, 0, .07], [90, 61, .065], [50, 0, .065], [90, -69, .065], [100, 132, .07], [90, 161, .065], [90, -148, .065], [70, 0, .07], [80, 74, .07], [90, -89, .07], [130, 0, .075], [70, 70, .07], [50, 0, .07], [90, -73, .07], [90, 131, .065], [120, 0, .075], [80, -57, .065], [70, 73, .065], [120, 0, .06]],
    props: { bush: .55, tree: .60, pine: 1.45, sakura: 0, city: 1, flowers: 0 },
    haze: '#34599c', hazeK: 1 / 420, shade: '#2b52a8', light: '#ffae62',
    grass: ['#0c1420', '#1c2c3c', '#6a3a5a', '#8a5a7a'], asphalt: ['#3a4058', '#4a5270', '#5a6484'], water: '#0c1f48', line: '#ffb347',
    sky: ['#0a1a52', '#15408c', '#2c74b4', '#7fa8c8'], cloud: ['#8fb0dc', '#6a8cc4', '#4668a8', '#2c4a88', '#1c3468'], fleck: '#6a8cc4', cirrus: '#3a6ab0',
    hills: ['#2c4a88', '#22386c', '#182a54', '#101e40'], sea: ['#12306a', '#8fd0e8'], turq: '#1f6a8c', town: 1, woods: ['#101e40', '#182a54', '#22386c'], mist: '#2c5a98', high: .6, stars: 1, glow: ['#ff9d6e', 0], cloudBase: 2, hz: 5, land: [[-.2, -1.2, -5, -7.4], [2.2, 2, 4, 4.2]] },
];
