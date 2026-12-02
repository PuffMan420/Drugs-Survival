export const TILE = 48;
// 5% nearer than the first camera distance (2800). The framed ground shrinks by the same amount.
const CAMERA_DISTANCE = 0.95;
// How much ground the frame shows around the player. 1 is the base frame (GROUND_W x GROUND_H).
// The lens is a normal one (CAMERA_FOV); these two change how far the camera sits, not the lens.
export const FOOT_VIEW = 0.90;
export const CAR_VIEW = 1.20;
// Normal, un-zoomed lens: vertical field of view in degrees. It used to be a 15 degree
// telephoto lens with the camera about 3000 units away. Same picture, no zoom.
export const CAMERA_FOV = 50;
// Seconds to ease between the foot and car frames, both ways.
export const VIEW_EASE = 2;
// Polar angle from straight up. 18 degrees toward south: a little off straight down, so you still see some of the sides.
export const CAMERA_ANGLE = 20 * Math.PI / 180;
// How fast the camera catches the way you walk or drive. Higher is faster.
// 0.06 (5× slower than 0.30) means a sudden quarter-turn is mostly caught in about 33 seconds. It eases.
export const CAMERA_TURN_SPEED = 0.06;
// How softly the turn starts and stops. Lower is softer (about 1 / seconds to ramp).
export const CAMERA_TURN_SOFT = 1.5;
// Fastest the camera may auto-follow, in radians per second (0.07 is about 4 degrees).
// 5× slower than 0.35 so auto-follow stays gentle and does not fight a manual aim.
export const CAMERA_TURN_MAX = 0.07;
// Radians per mouse pixel while Q is held. 0.005 is about 0.29 degrees per pixel.
export const CAMERA_YAW_MOUSE = 0.005;
// Seconds auto-follow stays paused after Q is released, so the camera holds the aim.
export const CAMERA_YAW_PAUSE = 2;
// On foot, the camera waits this long while you keep walking the same way.
export const CAMERA_TURN_HOLD = 0.4;
// On foot, a sharper change than this counts as a new way, and the wait starts again.
export const CAMERA_TURN_SAME = 35 * Math.PI / 180;
// Slower than this (units per second) counts as standing still, so the camera holds.
export const CAMERA_TURN_MOVE = 15;
// Distance from the player at view 1 on the base 16:9 frame. The camera sits this far out so the
// ground under the player fills the frame the way the old 2988-unit, 15 degree camera did:
// the frame half-height at the player (GROUND_H / 2) is this radius times tan(CAMERA_FOV / 2).
// main.js scales it by view and screen height.
// This is smaller than 1 because at 18 degrees the player is more foreshortened than on the old
// 30-degree camera. The camera sits closer so his head-to-feet height on screen stays 44.2 px
// (the size on main). Measured and adjusted in the 18-degree close-camera test.
export const CAMERA_PLAYER_FIT = 0.8202; // was 0.6835, +20% distance
const BASE_GROUND_H = 540 * CAMERA_DISTANCE;
export const CAMERA_RADIUS = ((BASE_GROUND_H / 2) / Math.tan((CAMERA_FOV / 2) * Math.PI / 180)) * CAMERA_PLAYER_FIT;
// The old far camera at 30 degrees (2988 units). Only used to keep the same amount of haze on the ground.
export const OLD_CAMERA_RADIUS = (((2800 * CAMERA_DISTANCE) / Math.cos(15 * Math.PI / 180)) * Math.cos(20 * Math.PI / 180)) / Math.cos(30 * Math.PI / 180);
// The camera still frames the original 960×540 view at this distance: 840×472.5.
const WORLD_W = 960;
const WORLD_H = 540;
export const GROUND_W = WORLD_W * CAMERA_DISTANCE;
export const GROUND_H = WORLD_H * CAMERA_DISTANCE;
export const PLAYER_SIZE = 32;
// Brisk walk, 5% faster than 80. player.js uses this on foot.
export const PLAYER_SPEED = 80 * 1.05;
export const CHUNK = 20;
// The main camera draws this layer. Ambient occlusion only reads layer 0,
// so light cards, flat shadow sheets, and the build preview do not darken the ground.
export const AO_SKIP_LAYER = 1;
// If the browser has not given the 3D drawing back this many seconds after
// losing it, the game offers a reload button.
export const CONTEXT_RESTORE_WAIT = 5;
