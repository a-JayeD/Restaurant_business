import type {LanguageMode} from '../types.ts';

export function bi(lang: LanguageMode, bn: string, en: string): string {
  if (lang === 'bn') return bn || en;
  if (lang === 'en') return en || bn;
  if (!bn) return en;
  if (!en || bn === en) return bn;
  return `${bn} / ${en}`;
}

export function primaryText(lang: LanguageMode, bn: string, en: string): string {
  if (lang === 'en') return en || bn;
  return bn || en;
}

export function secondaryText(lang: LanguageMode, bn: string, en: string): string | null {
  if (lang !== 'bn_en') return null;
  if (!bn || !en || bn === en) return null;
  return en;
}

export function speakVoiceAssist(enabled: boolean, bnText: string, enText: string): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
    const utterance = new SpeechSynthesisUtterance(bnVoice ? bnText : enText);
    utterance.lang = bnVoice ? bnVoice.lang : 'en-US';
    if (bnVoice) utterance.voice = bnVoice;
    utterance.rate = 0.96;
    window.speechSynthesis.speak(utterance);
  } catch {
    // speech synthesis is strictly optional
  }
}

export function playAlertChime(enabled = true): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 gentle pleasant bell
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // audio feedback is optional
  }
}

export const QUICK_CUSTOMIZATIONS = [
  {id: 'spicy', bn: 'ঝাল বেশি', en: 'Extra spicy'},
  {id: 'less_spicy', bn: 'ঝাল কম', en: 'Less spicy'},
  {id: 'cheese', bn: 'চিজ বেশি', en: 'Extra cheese'},
  {id: 'less_salt', bn: 'লবণ কম', en: 'Less salt'},
  {id: 'no_onion', bn: 'পেঁয়াজ ছাড়া', en: 'No onion'},
] as const;

export const PAYMENT_METHODS = [
  {id: 'cash', bn: 'ক্যাশ', en: 'Cash'},
  {id: 'bkash', bn: 'বিকাশ', en: 'bKash'},
  {id: 'nagad', bn: 'নগদ', en: 'Nagad'},
  {id: 'card', bn: 'কার্ড', en: 'Card'},
  {id: 'other', bn: 'অন্যান্য', en: 'Other'},
] as const;
