export interface DemoSong {
  id: string;
  title: string;
  blurb: string;
  file: string;
  tempo: number;
  keyId: string;
}

export const DEMOS: readonly DemoSong[] = [
  {
    id: 'school',
    title: '학교종',
    blurb: '같은 음이 두 번씩 이어져요',
    file: 'school.wav',
    tempo: 120,
    keyId: 'C',
  },
  {
    id: 'naboya',
    title: '나비야',
    blurb: '음을 붙였다가 길게 끌어요',
    file: 'naboya.wav',
    tempo: 120,
    keyId: 'C',
  },
  {
    id: 'scale',
    title: '다장조 음계',
    blurb: '올라갔다 한 박 쉬고 내려와요',
    file: 'scale.wav',
    tempo: 120,
    keyId: 'C',
  },
];
