/** Browsers only allow sound after the person has interacted with the page. */
export function attention() {
  try {
    const audio = new AudioContext();
    [0, 0.35, 0.7].forEach((start) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 660;
      volume.gain.setValueAtTime(0.15, audio.currentTime + start);
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + start + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + start);
      tone.stop(audio.currentTime + start + 0.3);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch {
    return;
  }
}
