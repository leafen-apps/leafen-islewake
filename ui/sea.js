// The water: one triangle and one shader. It is a plane seen from above, and
// tilts to a sea with a horizon for the first screen: every point of the
// picture is taken back to the plane, so the same waves reach from the board
// to the far line. What floats asks heightAt() where the water carries it.
//
// Lengths are CSS pixels; time is in seconds.
export const MOST_RINGS = 10, MOST_FLOATS = 24;

const vertex = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;
const fragment = `
precision highp float;
uniform vec2 size; uniform float ratio, time, night, swell, ebb, lane, danger, gleam, glow, bend, near, unit;
uniform vec4 board;            // left, top, width, height
uniform float edge;            // how much of the board there is to see
uniform vec4 floats[${MOST_FLOATS}];   // x, y of the base's middle, half its width, how much of it is there
uniform vec2 flats[${MOST_FLOATS}];  // how many times wider than deep its base is, and how high it stands, in cells
uniform vec4 lights[${MOST_FLOATS}];   // color and strength
uniform vec4 rings[${MOST_RINGS}];     // x, y, how far it has run, how strong
uniform vec3 deep, shoal, warm;
uniform sampler2D ground;        // what lies on the floor
uniform float grounded;          // 1 once it is here
uniform vec2 drift;              // how far the floor was drawn along
uniform sampler2D lace;          // torn foam, white on black
uniform float woven;             // 1 once it is here
uniform float drawn;             // how much of the board's edge the water has drawn, from the lower left both ways
uniform float drain, opened;     // how far the ebb draws the water back as it sets in; how far the lane has opened, from the left

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float cloudy(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }

// Light the waves gather on the floor: the seams between cells that drift, twice, a coarse net over a fine one.
float seams(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float one = 8., two = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 at = vec2(float(x), float(y));
    float h = hash(i + at), k = hash(i + at + 19.7);
    vec2 to = at + .5 + .38 * vec2(sin(t * (.6 + h * .5) + h * 6.28), cos(t * (.6 + k * .5) + k * 6.28)) - f;
    float d = dot(to, to);
    if (d < one) { two = one; one = d; } else if (d < two) two = d;
  }
  return sqrt(two) - sqrt(one);
}
float net(vec2 p, float t) {
  p += vec2(noise(p * .9 + t * .15), noise(p * .9 + 40. - t * .13)) * 1.1;
  float wide = seams(p, t), fine = seams(p * 1.7 + 5., t * 1.2);
  float line = exp(-wide * 6.5) * .62 + exp(-fine * 8.) * .26;
  return line * (.45 + .9 * noise(p * .55 + 9. + t * .1));
}

// Flecks of light on the water: thin and lens-shaped, each on for a moment of its own.
float flecks(vec2 q, float t) {
  float sum = 0.;
  for (int n = 0; n < 2; n++) {
    vec2 g = q * (n == 0 ? vec2(1.9, 7.5) : vec2(3.1, 11.)) + float(n) * 13.7;
    g.x += hash(vec2(floor(g.y), 4.2)) * 3.;
    vec2 i = floor(g), f = fract(g) - .5;
    float h = hash(i + 2.3), half_ = .16 + .30 * h;
    f.y += f.x * f.x * .9 - .05;
    float shape = 1. - f.x * f.x / (half_ * half_) - abs(f.y) / .20;
    sum += smoothstep(.0, .55, shape) * pow(max(0., sin(t * (1.6 + h * 1.6) + h * 60.)), 4.);
  }
  return sum;
}

// Glints: a point in every square of the water that lights up for a moment, now and then.
float glints(vec2 p, float t) {
  float sum = 0.;
  for (int n = 0; n < 2; n++) {
    vec2 q = p * (n == 0 ? 1. : 1.73) + float(n) * 17.3, i = floor(q), f = fract(q) - .5;
    float h = hash(i + 3.7);
    f -= (vec2(h, hash(i + 9.1)) - .5) * .6;
    float on = pow(max(0., sin(t * (.7 + h * 1.3) + h * 60.)), 24.) * step(.5, hash(i + 5.1)); f *= .75 + floor(h * 3.) * .45;
    float a = max(abs(f.x), abs(f.y));
    sum += on * (exp(-dot(f, f) * 260.) + .5 * night * exp(-abs(f.x) * 60. - abs(f.y) * 9.) + .7 * exp(-abs(f.y) * 70. - abs(f.x) * 7.)) * step(a, .5);
  }
  return sum;
}

// Foam torn into threads, 0 to 1: the smaller the second, the fewer are left.
float torn(vec2 p, float whole) {
  // Two sizes of it, turned against each other, so that no pattern comes back.
  vec2 on = mat2(.80, .60, -.60, .80) * p / (unit * 2.5), over = mat2(.36, -.93, .93, .36) * p / (unit * 1.5) + 3.7;
  float thread = woven > .5 ? texture2D(lace, abs(mod(on, 2.) - 1.)).r * .62 + texture2D(lace, abs(mod(over, 2.) - 1.)).r * .38 : cloudy(on * 7.);
  float at = 1. - clamp(whole, 0., 1.);
  return smoothstep(at, at + .30, thread) * step(.01, whole);
}

vec3 waves(vec2 p, float t) {   // the slope and the height
  vec3 sum = vec3(0.);
  float high = 1. + swell * 1.1;
  vec2 d; float a, k;
  k = 6.2832 / (unit * 2.9); d = vec2(.86, .51); a = dot(p, d) * k + t * 1.1; sum += vec3(d * cos(a), sin(a)) * .5 * high;
  k = 6.2832 / (unit * 1.7); d = vec2(-.42, .91); a = dot(p, d) * k + t * 1.45; sum += vec3(d * cos(a), sin(a)) * .32 * high;
  k = 6.2832 / (unit * .93); d = vec2(.98, -.2); a = dot(p, d) * k + t * 2.1; sum += vec3(d * cos(a), sin(a)) * .2;
  // In a swell long crests run across the whole sea, aslant, one every few seconds.
  float run = dot(p, vec2(.86, .51)) / (unit * 4.4) + sin(dot(p, vec2(-.51, .86)) / unit * .95) * .075 - t * .19, roll = pow(.5 + .5 * sin(run * 6.2832), 5.) * swell;
  sum += vec3(vec2(.86, .51) * cos(run * 6.2832) * roll * 1.5, roll * 1.5);
  k = 6.2832 / (unit * .53); d = vec2(.3, .95); a = dot(p, d) * k + t * 2.9; sum += vec3(d * cos(a), sin(a)) * .12;
  return sum;
}

float boxed(vec2 p, vec4 box, float round) {
  vec2 half_ = box.zw * .5, d = abs(p - box.xy - half_) - half_ + round;
  return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - round;
}

void main() {
  vec2 seen = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  float up = 1. - (near - seen.y) * bend;
  if (up <= .004) { gl_FragColor = vec4(0.); return; }
  float far = 1. / up;                                   // 1 at the near line, more towards the horizon
  vec2 p = vec2(size.x * .5 + (seen.x - size.x * .5) * far, bend < 1e-6 ? seen.y : near - (far - 1.) / bend);
  float detail = smoothstep(9., 1.5, far), haze = smoothstep(.16, .0, up);

  // The surface: slow waves, small ones, and rings that run out from what happened.
  vec3 wave = waves(p, time);
  float small = noise(p / unit * 5. + vec2(time * .5, time * .35)) + noise(p / unit * 9. - vec2(time * .4, -time * .6)) * .5;
  float crest = 0., trough = 0., laced = 0., wall = 0.;
  for (int n = 0; n < ${MOST_RINGS}; n++) {
    if (rings[n].w <= 0.) continue;
    vec2 to = p - rings[n].xy;
    float away = length(to * vec2(1., 1.12)), from = (away - rings[n].z) / (unit * .30), w = rings[n].w;
    float shape = exp(-from * from * .9) * w;
    wave.xy += to / max(away, 1.) * cos(from * 3.1) * shape * 2.4;
    wave.z += sin(from * 3.1 + 1.57) * shape;
    // Four things run together: a dark hollow before it, the lit wall of water, a lip of foam on
    // it, here broad and there hardly there, and behind it the lace it leaves, which tears.
    float lit_ = 1. + .35 * dot(to / max(away, 1.), vec2(-.7, -.7)), uneven = noise(p / unit * 1.3 + float(n) * 5.3) * .7 + noise(p / unit * 4.1 + float(n) * 2.1) * .3;
    float broad = mix(.10, .62, uneven) * mix(.30, 1., smoothstep(.7, 1.6, w)), lip = from + .25 * sin(uneven * 9.);
    crest += smoothstep(broad + .18, broad * .4, abs(lip)) * min(1., w * 1.3) * lit_ * (.55 + .45 * torn(p * 1.7 + 31., .9));
    wall += smoothstep(-2.4, -.35, from) * smoothstep(.35, -.15, from) * min(1., w) * lit_;
    trough += smoothstep(2.6, .7, from) * smoothstep(.05, .6, from) * min(1., w);
    laced += smoothstep(-5.4, -.9, from) * smoothstep(.0, -.7, from) * min(1., w * 1.4) * torn(p + float(n) * 17., clamp(.74 + from * .115, 0., .9) * min(1., .35 + w));
  }
  wave.xy *= .25 + .75 * detail;
  vec2 slope = wave.xy;
  vec2 through = p + slope * unit * .055 - drift;                // what lies under it is seen bent

  // How near the shore: the lagoon the board is, and every island's own shallows.
  float inside = boxed(p, board, unit * .42);
  float lagoon = smoothstep(unit * .55, -unit * .35, inside + (noise(p / unit * 1.6 + time * .06) - .5) * unit * .22) * edge;
  float shelf = 0., line = 0., wet = 0., shade = 0., blue = 0., sandy = 0.;
  vec3 lit = vec3(0.);
  for (int n = 0; n < ${MOST_FLOATS}; n++) {
    vec4 one = floats[n];
    if (one.w <= 0.) continue;
    vec2 to = seen - one.xy;                             // told where it is on the screen, whatever the sea's tilt
    if (abs(to.x) > one.z * 2. + unit) continue;
    float reach = one.z, flat_ = abs(flats[n].x);
    if (flats[n].x < 0.) to.y -= to.x * .46;               // a boat lies aslant, its bow to the lower right
    float away = length(to * vec2(1., flat_));
    float d = (away - reach) / unit;                     // in cells, from the edge of its land
    float wob = (noise(p / unit * 7. + time * .7 + float(n)) - .5) * .05 + sin(time * 2.1 + float(n) * 1.7) * .008;
    shelf = max(shelf, smoothstep(.34, .0, d) * one.w);
    wet = max(wet, smoothstep(.03, .0, d) * one.w);
    float broad = .012 + .030 * noise(p / unit * 3.1 + float(n) * 3.7 + time * .25);   // the foam is wider here and thinner there
    line = max(line, smoothstep(broad + .018, broad - .004, abs(d - .045 + wob * .35)) * (.62 + broad * 9.) * one.w);
    line = max(line, smoothstep(.022, .0, abs(d - .135 - wob - .02 * sin(time * 1.3 + float(n)))) * .42 * one.w);
    // Its shadow falls to the lower right, the higher it stands the longer.
    float tall = flats[n].y; vec2 thrown = to - vec2(reach * .34, reach * .22); thrown -= vec2(.83, .55) * clamp(dot(thrown, vec2(.83, .55)), 0., unit * .42 * tall); thrown /= vec2(reach * .98, reach * 1.02 / flat_);
    sandy = max(sandy, smoothstep(.26, .03, d) * one.w);
    shade = max(shade, smoothstep(1.1, .45, length(thrown + slope * .12)) * one.w);
    blue += smoothstep(.55, .0, abs(d - .16)) * one.w;
    if (lights[n].w > 0.) {
      vec2 down = to - vec2(0., reach * .55);
      float streak = exp(-abs(down.x) / (reach * .55)) * exp(-max(down.y, 0.) / (unit * .95)) * smoothstep(-reach * 1.1, 0., down.y);
      lit += lights[n].rgb * lights[n].w * smoothstep(one.z * 2. + unit, one.z * .9, abs(to.x)) * (streak * (.12 + 1.9 * smoothstep(.15, .85, sin(down.y / unit * 24. - time * 1.3 + noise(p / unit * 3. + float(n)) * 5.)) * smoothstep(-.4, .2, .5 - abs(down.x + sin(time * 2.6 + down.y) * unit * .03) / (reach * .8))) + exp(-length(to * vec2(.72, 1.5)) / (unit * .46)) * 1.25);
    }
  }
  shelf = clamp(shelf, 0., 1.);

  // The floor, and light on it.
  float clear = .26 + .50 * ebb + .14 * lane - .2 * swell;
  float dune = .5 + .5 * sin((through.y + sin(through.x / unit * 1.7 + 2.) * unit * .22 + noise(through / unit * 2.) * unit * .35) / unit * 15.);
  float reef = smoothstep(.56, .72, cloudy(through / unit * .8 + 11.));
  float shallow = clamp(lagoon * .92 + shelf * .22, 0., 1.);
  vec3 color = mix(deep, shoal, shallow);
  vec3 sand = mix(mix(shoal, vec3(.93, .82, .60), .66), shoal * 1.35 + vec3(.03, .05, .07), night);
  vec3 bed = mix(vec3(.93, .80, .58), vec3(.36, .34, .43), night);
  if (grounded > .5) {
    vec2 on = (through - board.xy - board.zw * .5) / (unit * vec2(4.9, 7.35)) + .5;
    vec3 floor_ = texture2D(ground, abs(mod(on, 2.) - 1.)).rgb;
    float bright_ = smoothstep(.45, .92, dot(floor_, vec3(.3, .5, .2)));
    bed = mix(floor_ * vec3(.97, .93, .88), mix(vec3(.15, .20, .40), vec3(.50, .58, .80), bright_ * bright_), night);     // by night navy in the hollows and silver on the ridges
    floor_ = mix(mix(vec3(.93, .80, .58), floor_, .72), vec3(.80, .93, 1.), .38 * (1. - ebb)) * mix(vec3(1.), vec3(.20, .36, .60), night);
    color = mix(color, floor_ * mix(shoal * 1.12 + .03, vec3(1.), ebb * .6), shallow * (.46 + .44 * ebb + .10 * lane - .16 * swell) * mix(1., .8, night));
  } else {
    color = mix(color, sand * (.92 + .1 * dune), shallow * clear * (1. - reef * .55));
    color = mix(color, deep * .82 + shoal * .1, reef * shallow * .3 * (1. - ebb * .3));
  }
  // The light comes from the upper left, and falls off over the board.
  float lie = clamp(dot((p - board.xy) / board.zw, vec2(.5)), 0., 1.);
  color = mix(color, mix(color * mix(vec3(1.12, 1.07, 1.02), vec3(1.02, 1.10, 1.22), night), mix(color * .82, deep, .22), lie), lagoon);
  color += (1. - night) * vec3(1., .80, .54) * (1. - lie) * (1. - lie) * .13 * lagoon;                    // the low sun from the upper left
  color = mix(color, color * vec3(.52, .74, .84), (1. - night) * smoothstep(.55, 1., lie) * .42 * lagoon);
  // Round the edge the floor comes up.
  float bank = smoothstep(-unit * .55, -unit * .02, inside + (noise(p / unit * 1.4) - .5) * unit * .3) * lagoon;
  color = mix(color, mix(vec3(.76, .95, .86), vec3(.20, .38, .60), night), bank * .26);
  color *= 1. + (cloudy(p / unit * .35 + time * .015) - .5) * .22;
  float nets = net(through / unit * 1.9, time * .9);
  color += nets * mix(vec3(.55, .68, .55), vec3(.10, .20, .34), night) * (shallow * .42 + .10) * (.50 - ebb * .10 + lane * .04 - swell * .16) * mix(1.25, .60, lie) * detail;
  color = mix(color, shoal * mix(1.18, 1.35, night) + .04, shelf * .42);

  // The shape of the surface under one sun, or one moon, upper left.
  vec3 normal = normalize(vec3(-slope * .52 - (small - .75) * .16 * detail, 1.));
  vec3 sun = normalize(vec3(-.55, -.62, .56));
  float facing = dot(normal, sun);
  color *= 1. + (facing - .56) * mix(.42, .55, night) * (1. + swell * .35);
  vec3 half_ = normalize(sun + vec3(0., .25, 1.));
  float shine = pow(max(dot(normal, half_), 0.), 120.);
  float sparkle = glints(p / unit * 2.6, time) * smoothstep(5., 1.2, far);
  // At night the moon lays a path over the sea from the upper left; there it glitters, elsewhere hardly.
  float calm_ = 1. - .72 * lagoon;                // over the board there is little of it: the isles come first
  float aside = abs(dot(seen - vec2(size.x * .12, 0.), vec2(.86, -.5))) / size.x, path = exp(-aside * aside * 18.) * night * clamp(1. - bend * unit * 9., 0., 1.);
  color += warm * path * (.05 + .55 * flecks(p / unit, time) * 1.6) * .8 * detail * calm_;
  color += vec3(.50, .66, .92) * night * clamp(1. - bend * unit * 9., 0., 1.) * flecks(p / unit + 5., time) * step(.95, hash(floor(p / unit * 1.9))) * .5 * detail * calm_;
  color += warm * (shine * .10 + sparkle * mix(.85, .16 + .5 * path, night)) * (1. - swell * .3);
  // The sun's road, or the moon's, on the far water.
  float road = exp(-pow((seen.x / size.x - mix(.26, .24, night)) * 3.4 * (.6 + up), 2.)) * smoothstep(.9, .05, up) * step(1e-6, bend);
  color += warm * road * (.10 + 1.3 * flecks(p / unit * .8, time)) * mix(.5, .85, night);

  // What passes over: cloud shadow, whitecaps, the lane's stream.
  float cloud = smoothstep(.47, .72, cloudy(p / unit * vec2(.13, .30) + vec2(-time * .022, time * .010) + 4.));
  color *= 1. - cloud * (.10 + .12 * swell) * (1. - night * .7);
  // A swell's crests: a dark face, a lit shoulder, and foam that breaks along the top.
  float ahead = dot(p + small * unit * .05, vec2(.86, .51)) / (unit * 4.4) + sin(dot(p, vec2(-.51, .86)) / unit * .95) * .075 - time * .19 + (noise(p / unit * .7) - .5) * .10, turn_ = sin(ahead * 6.2832), side_ = cos(ahead * 6.2832);
  float roll = pow(.5 + .5 * turn_, 5.) * swell * detail;
  color *= 1. - smoothstep(.0, .9, -side_) * smoothstep(-.5, .5, turn_) * swell * mix(.30, .34, night) * detail;
  color += roll * mix(vec3(.07, .17, .16), vec3(.05, .09, .15), night);
  color = mix(color, mix(vec3(.46, .95, .87), vec3(.20, .46, .80), night), smoothstep(.55, .93, turn_) * smoothstep(.35, -.25, side_) * swell * detail * .62);     // light through the wave, right under its top
  float along = dot(p, vec2(-.51, .86)) / unit, breaks = smoothstep(.30, .62, noise(vec2(along * .8, floor(ahead) * 7.3) + time * .10));
  float top_ = pow(.5 + .5 * turn_, 2.), lee = smoothstep(.15, .95, top_) * smoothstep(-.25, .55, side_);   // it breaks on top and trails down its back
  float cap = (torn(p * 1.5, smoothstep(.86, 1., top_) * 1.05) + torn(p * .9 + 40., lee * .46 * smoothstep(.45, .95, top_)) * .5) * breaks * swell * detail;
  color = mix(color, mix(vec3(1., .985, .93), vec3(.70, .82, 1.), night), clamp(cap, 0., 1.) * mix(.85, .55, night));
  // A lane: one bright current through the board and on past it, and all that glitters in it goes one way.
  float middle_ = board.y + board.w * .5 + sin(p.x / unit * .55 - time * .25) * unit * .5;
  float flow = smoothstep(1.7, .1, abs(p.y - middle_) / unit) * lane * detail * smoothstep(opened + .10, opened - .02, seen.x / size.x);
  color = mix(color, mix(vec3(.62, .98, .80), vec3(.20, .52, .66), night), flow * mix(.42, .50, night));
  // Its two edges are lines of foam that run along with it.
  color = mix(color, mix(vec3(1., .985, .93), vec3(.70, .82, 1.), night), smoothstep(.20, .0, abs(abs(p.y - middle_) / unit - 1.05)) * torn(p * 1.1 - vec2(time * unit * .5, 0.), .62) * lane * detail * .6 * smoothstep(opened + .10, opened - .02, seen.x / size.x));
  color += flow * flecks(vec2(p.x / unit - time * 1.5, p.y / unit), time * .6) * mix(vec3(.26, .30, .26), vec3(.12, .30, .34), night);
  // The ebb lays the edge of the board bare: wet sand, and a darker line where the water stood.
  float ebbed = smoothstep(0., .25, ebb);
  vec2 from_ = abs(p - board.xy - board.zw * .5) / (board.zw * .5 + unit * .2); from_ *= from_;
  float shore_ = (pow(dot(from_, from_), .25) - 1.) * board.z * .5 + (sin(p.x / unit * 1.7 + 2.) * .10 + sin(p.y / unit * 1.3 + p.x / unit * .6) * .16 + (noise(p / unit * 1.6 + 5.) - .5) * .22) * unit;
  float back = unit * drain;        // how far in from the edge it has run out
  float bare = smoothstep(-back, -back + unit * .10, shore_) * smoothstep(unit * .40, unit * .06, shore_) * ebbed * edge;
  float wetter = smoothstep(unit * .55, .0, shore_ + back);             // where the water just was it is darker, and holds the sky
  vec3 wetsand = bed * (.92 + .12 * noise(p / unit * 6.)) * (1. - .24 * wetter) + deep * wetter * .10;
  wetsand *= mix(1., mix(1.18, .84, lie), night);
  color = mix(color, wetsand, bare * .82);
  color += warm * bare * wetter * flecks(p / unit * 1.3, time) * .35;                      // it glistens
  float brim = shore_ + back + (noise(p / unit * 4. + time * .3) - .5) * unit * .05, ebbs = ebbed * edge;
  color = mix(color, mix(vec3(1., .985, .93), vec3(.62, .77, 1.), night), (smoothstep(unit * .085, unit * .02, abs(brim)) * .80 + smoothstep(unit * .20, 0., abs(brim + unit * .16)) * .35 * torn(p * 1.4, .7)) * ebbs);

  // Shadows, wet land and foam round all that floats; foam at the lagoon's edge.
  color *= 1. - vec3(.92, .74, .62) * shade * mix(.52, .46, night) * detail;
  color *= 1. - clamp(trough, 0., 1.) * mix(.26, .30, night);
  color = mix(color, mix(vec3(.72, .95, .80), vec3(.18, .40, .66), night), sandy * .42 * (1. - bare));
  color *= 1. - bare * sandy * .22;                                      // on the sand it has pressed a hollow instead
  line *= 1. - bare * .92;       // the shallows round it
  color = mix(color, mix(vec3(.05, .37, .42), vec3(.03, .07, .19), night), wet * .8 * (1. - bare));
  vec3 foam = mix(vec3(1., .985, .93), vec3(.70, .82, 1.), night);
  color = mix(color, foam, clamp(line, 0., 1.) * mix(.95, .72, night));
  float rim = inside + (noise(p / unit * 3.2 + time * .25) - .5) * unit * .09 + sin(time * 1.1 + p.x / unit) * unit * .012 - unit * .05;
  float hem = smoothstep(unit * .055, unit * .012, abs(rim)) + smoothstep(unit * .035, 0., abs(rim - unit * .09)) * .35 * noise(p / unit * 8. + time * .4);
  vec2 round_ = p - board.xy - board.zw * .5; float way_ = abs(atan(round_.y, round_.x) - 2.2); way_ = min(way_, 6.2832 - way_) / 3.1416;
  hem *= smoothstep(drawn + .02, drawn - .06, way_);
  color = mix(color, foam, smoothstep(.12, .0, abs(way_ - drawn)) * smoothstep(unit * .30, 0., abs(rim)) * step(.01, drawn) * step(drawn, .99) * edge);        // where it breaks as it draws
  vec3 hemColor = mix(foam, vec3(1., .47, .36), danger * .72);
  color = mix(color, hemColor, clamp(hem, 0., 1.) * edge * mix(.72, .95, danger) * mix(1., .72, night * (1. - danger)));
  color += vec3(1., .30, .22) * danger * (smoothstep(unit * .5, 0., abs(inside)) * .16 + smoothstep(-unit * .75, -unit * .02, inside) * smoothstep(unit * .1, 0., inside) * .30) * edge;
  color = mix(color, mix(vec3(.50, .95, .86), vec3(.20, .44, .78), night), clamp(wall, 0., 1.) * .55);
  color = mix(color, foam, clamp(laced, 0., 1.) * mix(.62, .42, night));
  color = mix(color, foam, clamp(crest, 0., 1.) * mix(.95, .80, night));

  // Night wakes blue sparks in the shallows and where water is stirred.
  float spark = min(1., glints(through / unit * 5.5 + vec2(time * .03, 0.), time * 1.4) * 1.6 + smoothstep(.80, .95, noise(through / unit * 14.)) * .25) * (.25 + .75 * smoothstep(-.2, .8, wave.z));
  color += night * .5 * vec3(.22, .75, 1.) * spark * (clamp(blue, 0., 1.) * .55 + clamp(crest, 0., 1.) * 1.2 + lagoon * .10) * detail;
  lit = lit / (1. + dot(lit, vec3(.5)));
  color += lit * mix(.12, .86, night);
  color += warm * glow * (.16 + .20 * clamp(crest + nets * .3, 0., 1.));     // the whole sea lights up
  color = mix(color, color * vec3(1.18, .93, .66) + vec3(.16, .07, .0), gleam);   // the palace's evening

  // By night all but the board sinks into the dark.
  color *= 1. - night * .34 * smoothstep(unit * .2, unit * 2.2, inside) * smoothstep(.1, 1., seen.y / size.y) * clamp(1. - bend * unit * 9., 0., 1.);

  // Far water goes into the air of the horizon.
  color = mix(color, color * .45 + vec3(1., .80, .60) * .55, (1. - night) * smoothstep(.62, .0, up) * step(1e-6, bend) * .55);       // the morning comes down on it
  color = mix(color, mix(vec3(.96, .90, .80), vec3(.13, .19, .38), night), haze * .8);
  color = mix(vec3(dot(color, vec3(.3, .59, .11))), color, 1.08);
  gl_FragColor = vec4(clamp(color, 0., 1.), 1.) * smoothstep(.004, .05, up);
}`;

const mix = (a, b, part) => a.map((each, index) => each + (b[index] - each) * part);
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
/** The colors of deep and shoal water, and what the light over them does to all that floats; by weather, day and night. */
export const PALETTE = {
  calm: [["#1591a0", "#4cc3c4", "#ffffff"], ["#0b1b4a", "#1f4c90", "#ffffff"]],
  swell: [["#155a7c", "#3a90a8", "#d3dfe9"], ["#071236", "#173f7c", "#d0d6e6"]],
  ebb: [["#3fa99f", "#b4dcc0", "#fff3dc"], ["#0c2350", "#2a5c86", "#e6efe6"]],
  lane: [["#0a8f95", "#3fc9bd", "#ffffff"], ["#0a2755", "#1c6290", "#ffffff"]],
};
/** The three colors now, where weathers may be partly there, two at once too. */
export function colors({ night, swell, ebb, lane }) {
  const parts = [["swell", swell], ["ebb", ebb], ["lane", lane]].filter(([, part]) => part > 0);
  const all = parts.reduce((sum, [, part]) => sum + part, 0), rest = Math.max(0, 1 - all);
  return [0, 1, 2].map((which) => {
    const at = (kind) => mix(rgb(PALETTE[kind][0][which]), rgb(PALETTE[kind][1][which]), night);
    return parts.reduce((sum, [kind, part]) => at(kind).map((each, index) => sum[index] + each * part / Math.max(1, all)), at("calm").map((each) => each * rest));
  });
}

/** The slow waves' height at a point, -1 to 1 or so, and the rings' on top: the shader's, said again for what floats. */
export function heightAt(x, y, time, unit, swell, rings = []) {
  const wave = (length, dx, dy, speed, high) => Math.sin((x * dx + y * dy) * 6.2832 / (unit * length) + time * speed) * high;
  let sum = (wave(2.9, .86, .51, 1.1, .5) + wave(1.7, -.42, .91, 1.45, .32)) * (1 + swell * 1.1);
  sum += (.5 + .5 * Math.sin(((x * .86 + y * .51) / (unit * 4.4) + Math.sin((y * .86 - x * .51) / unit * .95) * .075 - time * .19) * 6.2832)) ** 5 * swell * 1.5;
  for (const [cx, cy, run, strong] of rings) {
    if (strong <= 0) continue;
    const from = (Math.hypot(x - cx, (y - cy) * 1.12) - run) / (unit * .3);
    if (Math.abs(from) < 3) sum += Math.sin(from * 3.1 + 1.57) * Math.exp(-from * from * .9) * strong * 2.2;
  }
  return sum;
}

export function openSea(canvas, plain = false) {
  const gl = !plain && canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return stillSea(canvas);
  let places;
  const build = () => {
    const program = gl.createProgram();
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, code); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, "at");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "at"), 2, gl.FLOAT, false, 0, 0);
    places = Object.fromEntries(["size", "ratio", "time", "night", "swell", "ebb", "lane", "danger", "gleam", "glow", "bend", "near", "unit", "board", "edge", "floats", "lights", "rings", "flats", "deep", "shoal", "warm", "ground", "grounded", "drift", "lace", "woven", "drain", "opened", "drawn"].map((name) => [name, gl.getUniformLocation(program, name)]));
  };
  // The pictures it reads, once they have come: the floor, and torn foam.
  const pictures = [null, null], there = [0, 0];
  const lay = (which) => {
    if (!pictures[which]) return;
    gl.activeTexture(which ? gl.TEXTURE1 : gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [what, how] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, what, how);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, pictures[which]);
    there[which] = 1;
  };
  try { build(); } catch (error) {        // a graphics card that can't: calm water instead
    console.warn(error);
    const other = canvas.cloneNode(); canvas.replaceWith(other);
    return stillSea(other);
  }
  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => { build(); lay(0); lay(1); lost = false; });
  const floats = new Float32Array(MOST_FLOATS * 4), lights = new Float32Array(MOST_FLOATS * 4), rings = new Float32Array(MOST_RINGS * 4), flats = new Float32Array(MOST_FLOATS * 2).fill(1.5);
  return {
    /** Gives it a picture: the floor of the sea, or torn foam. */
    picture(name, image) { const which = name === "floor" ? 0 : 1; pictures[which] = image; try { if (!lost) lay(which); } catch { pictures[which] = null; there[which] = 0; } },
    draw(now) {
      if (lost) return;
      const wide = Math.max(1, Math.round(now.width * now.ratio)), high = Math.max(1, Math.round(now.height * now.ratio));
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; gl.viewport(0, 0, wide, high); }
      floats.fill(0); lights.fill(0); rings.fill(0);
      now.floats.slice(0, MOST_FLOATS).forEach((each, index) => { floats.set([each.x, each.y, each.reach, each.there], index * 4); flats[index * 2] = each.flat ?? 1.5; flats[index * 2 + 1] = each.tall ?? .5; if (each.light) lights.set(each.light, index * 4); });
      now.rings.slice(-MOST_RINGS).forEach((each, index) => rings.set(each, index * 4));
      const [deep, shoal] = colors(now);
      gl.uniform2f(places.size, now.width, high / now.ratio);
      for (const name of ["ratio", "time", "night", "swell", "ebb", "lane", "danger", "gleam", "glow", "bend", "near", "unit", "edge", "drain", "opened"]) gl.uniform1f(places[name], now[name] ?? 0);
      gl.uniform1f(places.drawn, now.drawn ?? 1.2);
      gl.uniform4fv(places.board, now.board); gl.uniform1i(places.ground, 0); gl.uniform1i(places.lace, 1); gl.uniform1f(places.grounded, there[0]); gl.uniform1f(places.woven, there[1]); gl.uniform2fv(places.drift, now.drift ?? [0, 0]);
      gl.uniform2fv(places.flats, flats); gl.uniform4fv(places.floats, floats); gl.uniform4fv(places.lights, lights); gl.uniform4fv(places.rings, rings);
      gl.uniform3fv(places.deep, deep); gl.uniform3fv(places.shoal, shoal);
      gl.uniform3fv(places.warm, mix([1, .95, .78], [.72, .84, 1], now.night));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

// Where there is no WebGL: calm colors, and foam round what floats.
function stillSea(canvas) {
  const pen = canvas.getContext("2d"), css = (color) => `rgb(${color.map((each) => Math.round(each * 255)).join(" ")})`;
  return {
    picture() {},
    draw(now) {
      const wide = Math.round(now.width * now.ratio), high = Math.round(now.height * now.ratio);
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
      const [deep, shoal] = colors(now), top = now.bend > 1e-6 ? Math.max(0, now.near - 1 / now.bend) : 0;
      pen.setTransform(now.ratio, 0, 0, now.ratio, 0, 0);
      pen.clearRect(0, 0, now.width, now.height);
      const fall = pen.createLinearGradient(0, top, 0, now.height);
      fall.addColorStop(0, css(mix(deep, shoal, .6))); fall.addColorStop(1, css(deep));
      pen.fillStyle = fall; pen.fillRect(0, top, now.width, now.height - top);
      if (now.edge > 0) {
        const [x, y, w, h] = now.board;
        pen.globalAlpha = now.edge; pen.fillStyle = css(shoal); pen.strokeStyle = now.danger > .3 ? "#ff6b55" : "#ffffffb0"; pen.lineWidth = 3;
        pen.beginPath(); pen.roundRect(x - 8, y - 8, w + 16, h + 16, now.unit * .4); pen.fill(); pen.stroke(); pen.globalAlpha = 1;
      }
      pen.strokeStyle = now.night > .5 ? "#a9ccfa" : "#fff";
      now.floats.forEach((each, index) => {
        if (each.there <= 0) return;
        pen.globalAlpha = each.there; pen.lineWidth = now.unit * .04;
        pen.beginPath(); pen.ellipse(each.x, each.y, each.reach + now.unit * (.045 + .01 * Math.sin(now.time * 2 + index)), each.reach / Math.abs(each.flat ?? 1.5) + now.unit * .035, 0, 0, 7); pen.stroke();
      });
      for (const [x, y, run, strong] of now.rings) { pen.globalAlpha = Math.max(0, Math.min(1, strong)) * .6; pen.beginPath(); pen.ellipse(x, y, run, run / 1.12, 0, 0, 7); pen.stroke(); }
      pen.globalAlpha = 1;
    },
  };
}
