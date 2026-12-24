/**
 * The tone that rings when a request comes in.
 *
 * An offer the rider does not hear about is not an offer. Three screens can be
 * the one holding a ringing offer — home, the Jobs tab's Live lane and the
 * offer detail — and under expo-router's tabs **all three can be mounted at
 * once**. So the player is a module-scope singleton behind two counters: a
 * screen raises a *voice* while it has something ringing, and the tone plays
 * while any voice is raised. Three mounted screens each owning their own
 * player is three rings in a round, which sounds exactly like a fault.
 *
 * The second counter is the *mute*. The offer detail screen raises one for as
 * long as it is open: the rider is looking at the offer, with its own countdown
 * in front of them, and a tone that keeps ringing at the person already reading
 * it is the app shouting at someone who answered. Home does not know the detail
 * screen was pushed over it, so the detail screen says so.
 *
 * ## What it is careful about
 *
 * - **It plays through the silent switch.** `playsInSilentMode: true`. A rider
 *   on a motorcycle has their phone on silent as a matter of course, and this
 *   is the one sound in the app that is the difference between working and not.
 *   It is deliberately not used for anything else — a notification chirp that
 *   overrode the silent switch would teach riders to disable the ring that
 *   matters.
 * - **It mixes rather than interrupts.** `interruptionMode: "mixWithOthers"`,
 *   so a rider listening to the radio or following spoken directions keeps
 *   both. Ducking another app's audio for a 2.3-second loop that repeats is
 *   how a tone gets silenced for good.
 * - **It stops when the app leaves the foreground.** A loop ringing from a
 *   backgrounded app is not an alert, it is a noise with no screen attached to
 *   it; the background channel is a push notification (still unwired — see the
 *   hand-off). Coming back to the foreground with the offer still live rings
 *   again, because the voice is recomputed from the offer list.
 * - **One haptic per ring, on the leading edge.** Not per loop: a pocket that
 *   buzzes every 2.3 seconds for the length of an offer window is the thing
 *   riders complain about, and the tone is already repeating.
 * - **No audio is a degraded app, never a broken one.** Every call is guarded.
 *   Web has no native module at all and a simulator can refuse the session; the
 *   offer card, the countdown and the haptic still land.
 *
 * ## Why the asset is generated
 *
 * `assets/audio/offer-ring.wav` is drawn by `scripts/make-ringtone.mjs` and
 * committed. A ringtone downloaded from the web carries a licence this project
 * cannot audit. Re-run `npm run assets:ringtone` to change it; the generator's
 * header explains every frequency in it.
 */
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

/**
 * Required at module scope, not inside the effect: Metro resolves `require` of
 * an asset to a numeric module id at build time, and the first ring should not
 * wait on a resolution.
 */
const RING = require("../../assets/audio/offer-ring.wav");

/** Loud enough to be heard, short of the distortion a phone speaker adds at 1.0. */
const VOLUME = 0.9;

let player: AudioPlayer | null = null;
/** How many mounted screens currently have something ringing. */
let voices = 0;
/** How many mounted screens are asking for silence — the offer detail screen. */
let mutes = 0;
let playing = false;
let audioModeSet = false;

function ensurePlayer(): AudioPlayer | null {
  if (player) return player;
  try {
    const next = createAudioPlayer(RING);
    next.loop = true;
    next.volume = VOLUME;
    player = next;
    return next;
  } catch (error) {
    if (__DEV__) console.warn("[ring] could not create the player", error);
    return null;
  }
}

function configureAudio() {
  if (audioModeSet) return;
  audioModeSet = true;
  void setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: "mixWithOthers",
    shouldPlayInBackground: false,
  }).catch((error) => {
    if (__DEV__) console.warn("[ring] could not set the audio mode", error);
  });
}

/**
 * Is the app in front of the rider?
 *
 * **Not** `currentState === "active"`, which was the first spelling and was
 * wrong twice over. `"inactive"` is iOS's transitional state — the
 * notification shade pulled down, an incoming-call banner, the app switcher —
 * and a ring that cuts out every time a rider glances at a notification reads
 * as a fault in the app. And `currentState` is `undefined` until the platform
 * has first reported, which includes the cold start a push notification would
 * cause: refusing to ring because nobody has told us yet is the worst
 * available default for an alert.
 *
 * So the question is the narrow one: has the app been put away?
 */
function inForeground(): boolean {
  return AppState.currentState !== "background";
}

/**
 * Bring the player in line with the counters.
 *
 * The one place `play` and `pause` are called, so no caller has to reason
 * about whether it is the first voice or the last.
 */
function apply() {
  const wanted = voices > 0 && mutes === 0 && inForeground();
  if (wanted === playing) return;
  playing = wanted;

  if (!wanted) {
    if (!player) return;
    try {
      player.pause();
      void player.seekTo(0).catch(() => {});
    } catch (error) {
      if (__DEV__) console.warn("[ring] could not stop", error);
    }
    return;
  }

  configureAudio();
  const current = ensurePlayer();
  if (!current) return;
  // From the top, and **seek before play**: a loop resumed mid-burst starts on
  // a clipped tone, which is the one sound here that reads as a glitch rather
  // than a ring. `seekTo` is async, so play is chained off it rather than
  // raced with it.
  void current
    .seekTo(0)
    .catch(() => {})
    .then(() => {
      try {
        if (playing) current.play();
      } catch (error) {
        if (__DEV__) console.warn("[ring] could not play", error);
      }
    });
}

/**
 * The counters, behind named functions.
 *
 * The hooks below are the API screens use; these are what the hooks do, and
 * they are exported because that is the part worth testing. A ringing offer
 * lives for `offer_timeout_seconds` — 45 by default — so every transition
 * ("opening the offer silences it", "the last voice stops it") is a race
 * against the clock when driven through a device, and a race is not a
 * measurement. Here they are decisions about two integers.
 *
 * Same shape as `SwipeAction.tsx`: mutable module state, every field behind a
 * method, nothing read during render.
 */
export const ringControl = {
  addVoice() {
    voices += 1;
    apply();
  },
  dropVoice() {
    voices = Math.max(0, voices - 1);
    apply();
  },
  silence() {
    mutes += 1;
    apply();
  },
  unsilence() {
    mutes = Math.max(0, mutes - 1);
    apply();
  },
  /** For tests: the module is a singleton and jest keeps it between cases. */
  reset() {
    voices = 0;
    mutes = 0;
    playing = false;
    player = null;
    audioModeSet = false;
  },
};

/**
 * Ring while `active`.
 *
 * Safe to call from several mounted screens at once, and safe to call with a
 * value that flips on every poll — the tone starts on the first voice and
 * stops on the last.
 */
export function useOfferRingtone(active: boolean) {
  useEffect(() => {
    if (!active) return;

    ringControl.addVoice();

    // The leading edge only. Android's warning pattern is the closest thing it
    // has to iOS's notification tap.
    void Haptics.notificationAsync(
      Platform.OS === "android"
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Success,
    ).catch(() => {});

    const subscription = AppState.addEventListener("change", apply);

    return () => {
      subscription.remove();
      ringControl.dropVoice();
    };
  }, [active]);
}

/**
 * Hold the tone silent while this screen is open.
 *
 * For the offer detail screen: the rider is already looking at the offer and
 * its countdown, and home — still mounted underneath — has no way of knowing
 * that on its own.
 */
export function useRingtoneSilenced(silenced: boolean) {
  useEffect(() => {
    if (!silenced) return;
    ringControl.silence();
    return () => ringControl.unsilence();
  }, [silenced]);
}
