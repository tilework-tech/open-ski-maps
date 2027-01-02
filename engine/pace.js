// How sharp the ground is while the view moves. A picture of it costs by far the
// most of a frame, and a phone that cannot keep up looks better smooth than sharp.
// At rest the ground is always drawn with every pixel, so this is only about turns,
// pinches and flights. No DOM or WebGL.

/** The least share of the width and the height. Less would look blurred. */
const LEAST = 0.6;
/** A frame that takes longer than this missed a beat of a common screen, in ms. */
const SLOW = 22,
  /** And about this long is what a frame should take. */
  AIM = 16;
/** No frame takes this many ms. The page was away, or the computer slept. */
const PAUSE = 1000;
/**
 * The GPU is up to this many frames behind the page. So that many say nothing about
 * a turn that just began, or about a change that was just made.
 */
const BEHIND = 2;
/** This many frames decide together, so that a single late one changes nothing. */
const SEVERAL = 3;
/** After this many such groups without a slow one, try a sharper picture. */
const PATIENCE = 8;
/** For so many groups, nobody asks again whether fewer pixels help. */
const TRUST = 60;
/** Fewer pixels have to save at least this share of the time. */
const GAIN = 0.06;

/**
 * Ask `share` for the share of the width and the height to draw while the view
 * moves, and tell `took` how long each of these frames was on the screen, in ms, and
 * whether it is the first of a movement.
 */
export function pacer() {
  let share = 1,
    recent = [],
    skip = 0,
    calm = 0,
    patience = PATIENCE,
    before = 0, // The share before a try with more, until that proves itself.
    whole = 0, // What frames with all pixels took in this view, if that is known.
    trust = 0, // For how many groups to believe that fewer pixels are quicker.
    trusted = TRUST,
    wondered = 0, // For how many groups nobody knew.
    futile = 0; // What frames took when fewer pixels did not help.
  function judge(time) {
    if (share === 1) whole = time;
    if (time <= SLOW) {
      if (share === 1) return;
      if (before && calm) before = 0;
      if (++calm < patience) return;
      calm = 0;
      before = share;
      share = Math.min(1, share * 1.15);
      return;
    }
    calm = 0;
    if (before) {
      // That was more than it can draw. Wait longer before the next try.
      share = before;
      before = 0;
      patience *= 2;
    } else if (share > LEAST) {
      if (time < 1.5 * futile) return;
      futile = 0;
      share *= Math.max(0.7, Math.min(0.92, Math.sqrt(AIM / time)));
      if (share < 1.05 * LEAST) share = LEAST;
    } else if (trust) trust--;
    else if (!whole) {
      // Have a look at all pixels, or a device without a gain would never get them
      // back.
      if (++wondered < patience) return;
      wondered = 0;
      share = 1;
    } else if (time < (1 - GAIN) * whole) {
      trust = trusted;
      trusted *= 2;
    } else {
      // Something else holds the frames up, such as a phone that saves power.
      share = 1;
      futile = time;
    }
  }
  return {
    get share() {
      return share;
    },
    took(time, first = false) {
      if (first) {
        recent = [];
        skip = BEHIND;
        // The view may be another one.
        whole = 0;
      }
      if (time > PAUSE || skip-- > 0) return;
      recent.push(time);
      if (recent.length < SEVERAL) return;
      const [, middle] = recent.sort((a, b) => a - b);
      recent = [];
      const was = share;
      judge(middle);
      skip = share === was ? 0 : BEHIND;
    },
  };
}

/** So many late frames end the work that a rest is used for. */
const LATE = 3;
/**
 * Once the view rests, a quick device draws the ground some more times to make it
 * smoother. Ask `takes` before each of them, with the time of the frame. A device
 * that is late too often stops, and leaves the next rests alone: first one of them,
 * then two, then four. Tell `begin` about every other picture of the ground.
 */
export function breather() {
  let before = 0, // The time of the last such frame, if this rest had one.
    late = 0,
    asked = false,
    skip = 0,
    penalty = 1;
  return {
    begin() {
      if (asked && skip) skip--;
      else if (asked && !late) penalty = 1;
      before = late = 0;
      asked = false;
    },
    takes(time) {
      const resumes = !asked;
      asked = true;
      if (skip || late >= LATE) return false;
      if (!resumes && time - before > SLOW && ++late >= LATE) {
        // This rest ends too, and is not one of those that are left alone.
        skip = penalty + 1;
        penalty *= 2;
        return false;
      }
      before = time;
      return true;
    },
  };
}
