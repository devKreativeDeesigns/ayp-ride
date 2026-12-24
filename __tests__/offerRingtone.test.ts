/**
 * The ring's voice/mute counting.
 *
 * This is the part of the ringtone a device cannot pin down. On an Android
 * emulator the tone was proved to play: with an offer live and the rider
 * online and idle, `adb shell dumpsys audio` showed the app's own uid
 * producing a `state:started` AudioTrack at `sampleRate=22050`,
 * `channelMask=0x1` — mono, at exactly the rate `scripts/make-ringtone.mjs`
 * writes — and nothing at all with no offer in hand.
 *
 * What that walk could *not* settle is the transitions. A ringing offer lives
 * for `offer_timeout_seconds` (45 by default), so "opening the offer silences
 * it" and "the last voice stops it" are races against the clock when driven
 * through a phone — twice during the walk the offer was accepted or timed out
 * before the next reading, which is a race, not a measurement.
 *
 * So the transitions are settled here, where they are decisions about two
 * integers:
 *
 * - home and the Jobs lane can both be mounted and must produce **one** ring,
 *   not two in a round;
 * - the offer detail silences it while open, because the rider is already
 *   reading the countdown;
 * - the last voice to drop is the one that stops it.
 *
 * `play` and `pause` are counted rather than any player state, because those
 * calls are what this module decides; whether a speaker then makes a noise is
 * the platform's job, and the emulator is the evidence for that half.
 */

// `mock`-prefixed, because a `jest.mock` factory is hoisted above the file and
// may only reach variables whose names say they are mocks.
const mockPlay = jest.fn();
const mockPause = jest.fn();
const mockSeekTo = jest.fn(() => Promise.resolve());
const mockSetAudioMode = jest.fn(() => Promise.resolve());
const mockCreatePlayer = jest.fn(() => ({
  play: mockPlay,
  pause: mockPause,
  seekTo: mockSeekTo,
  loop: false,
  volume: 1,
}));

jest.mock("expo-audio", () => ({
  createAudioPlayer: mockCreatePlayer,
  setAudioModeAsync: mockSetAudioMode,
}));

jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: "success", Warning: "warning" },
}));

// **`require`, not `import`.** Babel hoists an `import` above the `const`
// declarations above, so the `jest.mock` factory would run while every
// `mock…` binding was still uninitialised and hand the module an `expo-audio`
// with no `setAudioModeAsync` on it. A `require` down here runs in source
// order, after the doubles exist.
const { ringControl } =
  require("@/components/useOfferRingtone") as typeof import("@/components/useOfferRingtone");

/** `seekTo` is chained before `play`, so the tone starts a microtask later. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the offer ring", () => {
  beforeEach(() => {
    // One player for the whole app is the point of the module, so the state
    // is module-scoped and has to be put back between cases.
    ringControl.reset();
    mockPlay.mockClear();
    mockPause.mockClear();
    mockCreatePlayer.mockClear();
    mockSetAudioMode.mockClear();
  });

  it("stays silent, and builds nothing, while nothing is ringing", async () => {
    await settle();
    expect(mockPlay).not.toHaveBeenCalled();
    // A rider who never gets an offer never pays for a player.
    expect(mockCreatePlayer).not.toHaveBeenCalled();
  });

  it("rings when a screen raises a voice", async () => {
    ringControl.addVoice();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockCreatePlayer).toHaveBeenCalledTimes(1);
  });

  it("rings once, not twice, when two screens hold the same offer", async () => {
    // Home and the Jobs tab's Live lane are both mounted under the tabs. Two
    // players here is two rings in a round, which sounds like a fault.
    ringControl.addVoice();
    ringControl.addVoice();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockCreatePlayer).toHaveBeenCalledTimes(1);

    // One of them going quiet must not stop the other's ring.
    ringControl.dropVoice();
    expect(mockPause).not.toHaveBeenCalled();

    ringControl.dropVoice();
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  it("goes quiet when the offer stops ringing", async () => {
    ringControl.addVoice();
    await settle();
    ringControl.dropVoice();
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  it("is silenced while the offer detail is open, and rings again on the way back", async () => {
    ringControl.addVoice();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(1);

    // The rider opened the offer: the countdown is in front of them already.
    ringControl.silence();
    expect(mockPause).toHaveBeenCalledTimes(1);

    // Back to home, offer still live.
    ringControl.unsilence();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(2);
  });

  it("does not ring while silenced, however many voices arrive", async () => {
    ringControl.silence();
    ringControl.addVoice();
    ringControl.addVoice();
    await settle();
    expect(mockPlay).not.toHaveBeenCalled();

    ringControl.unsilence();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });

  it("never pauses a tone it never started", async () => {
    // The guard that matters when a poll flips `active` off and on again with
    // nothing ringing in between: `pause` on a player that was never built
    // would throw, and the catch would hide it.
    ringControl.dropVoice();
    ringControl.unsilence();
    await settle();
    expect(mockPause).not.toHaveBeenCalled();
    expect(mockCreatePlayer).not.toHaveBeenCalled();
  });

  it("sets the audio mode once, not on every ring", async () => {
    ringControl.addVoice();
    await settle();
    ringControl.dropVoice();
    ringControl.addVoice();
    await settle();
    expect(mockPlay).toHaveBeenCalledTimes(2);
    expect(mockSetAudioMode).toHaveBeenCalledTimes(1);
  });
});
