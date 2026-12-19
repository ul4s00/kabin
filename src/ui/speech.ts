/**
 * Tarayıcı ses girişi/çıkışı. Kafa ünitesinin mikrofonu çalışmadığı için
 * ses girişi isteğe bağlıdır: yoksa hızlı komut düğmeleri ve (park hâlinde)
 * yazı ile soru sorulur. Android'de bunun yerini kabuktaki SpeechRecognizer /
 * harici mikrofon / iPhone mikrofon köprüsü alır (docs/MIMARI.md).
 */
interface RecognitionResultLike { 0: { transcript: string }; isFinal: boolean }
interface RecognitionEventLike { results: ArrayLike<RecognitionResultLike> }
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export class SpeechIO {
  private rec: RecognitionLike | null = null;

  get canListen(): boolean { return recognitionCtor() !== null; }
  get canSpeak(): boolean { return typeof speechSynthesis !== 'undefined'; }

  listen(onInterim: (text: string) => void): Promise<string> {
    const Ctor = recognitionCtor();
    if (!Ctor) return Promise.reject(new Error('Ses tanıma yok'));
    this.cancel();
    return new Promise((resolve, reject) => {
      const rec = new Ctor();
      this.rec = rec;
      rec.lang = 'tr-TR';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let finalText = '';
      rec.onresult = (e) => {
        let text = '';
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        onInterim(text);
        if (e.results[e.results.length - 1].isFinal) finalText = text;
      };
      rec.onerror = (e) => reject(new Error(e.error));
      rec.onend = () => { this.rec = null; finalText ? resolve(finalText) : reject(new Error('no-speech')); };
      rec.start();
    });
  }

  cancel(): void { this.rec?.abort(); this.rec = null; }

  speak(text: string): void {
    if (!this.canSpeak) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('tr'));
    if (voice) u.voice = voice;
    u.rate = 1.02;
    speechSynthesis.speak(u);
  }
}
