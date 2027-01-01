// Which classes build a road: FROSTLINE has two ground courses — Snow Run and Night Ride.
// main.js asks for World, Path, Game and so on by these names.
import * as path from './course-path.js?v=20270101.15';
import * as sky from './sky-renderer.js?v=20270101.15';
import * as trees from './roadside-trees.js?v=20270101.15';
import * as world from './road-world.js?v=20270101.15';
import * as game from './skate-game.js?v=20270101.15';
import * as fx from './road-effects.js?v=20270101.15';
import { bakeNight } from './night-lighting.js?v=20270101.15';
export { stage } from './game-stage.js?v=20270101.15';

// each of these is called with `new`, and hands back an object of the right class
export function Path(c) { return new path.Path(c); }
export function Endless(c) { return new path.Endless(c); }
export function World(R, p, c, ...a) { return new world.World(R, p, c, ...a); }
export function Game(p, c) { return new game.Game(p, c); }
export function Things(g, p) { return new fx.Things(g, p); }
export const bakeSky = (R, c, w) => (c.dark ? bakeNight : sky.bakeSky)(R, c, w);
export const bakePlants = (R, c) => trees.bakeLeaves(R, c);
// nothing extra has to be fetched before a course can be built
export async function prepare() { }
