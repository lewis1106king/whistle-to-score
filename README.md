# 휘파람 악보

휘파람이나 콧노래를 악보로 바꿔 주는 브라우저 앱입니다. 마이크 녹음도, 예시 곡도 모두 이 안에서만 처리하고 서버로 올리지 않습니다.

**English.** Whistle to Score turns whistling or humming into sheet music in the browser. Pitch is estimated with our own YIN implementation, smoothed, split into notes, quantized to a tempo and key, then drawn with VexFlow. You can edit notes, play them back, and export MIDI, MusicXML, or PNG. Three bundled melodies work without a microphone. Nothing is uploaded.

실행 중인 페이지: [https://lewis1106king.github.io/whistle-to-score/](https://lewis1106king.github.io/whistle-to-score/)

![학교종을 악보로 옮긴 화면](docs/hero.png)

![예시 곡을 고르고 음을 고친 뒤 재생하는 과정](docs/demo.gif)

## 무엇을 하나요

- 마이크로 휘파람이나 콧노래를 녹음합니다. 녹음은 최대 30초입니다.
- 녹음하는 동안 음높이가 피아노 롤처럼 흐르고, 지금 음이 얼마나 가까운지 센트 단위로 보여 줍니다.
- 녹음이 끝나면 조, 빠르기, 8분음표 또는 16분음표 격자에 맞춰 악보를 그립니다.
- 음을 눌러 반음, 길이, 쉼표를 고칩니다. 방향키로도 바꿀 수 있습니다.
- 사인파로 다시 듣고, MIDI, MusicXML, PNG로 저장합니다.
- 마이크가 없으면 학교종, 나비야, 다장조 음계로 같은 과정을 볼 수 있습니다.

음 이름은 `솔 · G4`, `올림파 · F♯4`, `내림시 · B♭4`처럼 계이름과 알파벳을 같이 씁니다. 계이름은 고정 도입니다. 다장조의 도가 언제나 도입니다.

## 소리가 악보가 되기까지

```mermaid
flowchart LR
  mic[마이크 또는 예시 음원] --> frames[짧은 창으로 나누기]
  frames --> yin[YIN으로 기본 주파수]
  yin --> smooth[중앙값으로 다듬기]
  smooth --> onset[온셋에서 음표 나누기]
  onset --> quant[조와 박자에 맞추기]
  quant --> score[VexFlow 악보]
  score --> out[재생 / MIDI / MusicXML / PNG]
```

오디오 스레드는 AudioWorklet이 맡습니다. 512샘플씩 메인 스레드로 넘기고, 음높이 계산은 테스트할 수 있게 메인 스레드의 같은 함수로 합니다. 녹음이 끝나면 쌓아 둔 파형을 한 번 더 분석해서, 실시간으로 보던 선과 최종 악보가 같은 기준을 쓰게 했습니다.

## 음높이를 어떻게 찾나

[YIN](https://doi.org/10.1121/1.1458024) (de Cheveigné & Kawahara, 2002)을 직접 구현했습니다. 휘파람은 거의 사인파라서, 자기 자신과 한 주기만큼 어긋난 신호가 가장 비슷합니다.

1. **차이 함수.** 지연 τ마다 `(x[n] - x[n+τ])²`를 더합니다. 주기의 배수에서 값이 작아집니다.
2. **누적 평균으로 정규화.** 짧은 지연은 원래 차이가 작아서, 나누지 않으면 한 옥타브 아래를 고르기 쉽습니다. 누적 평균으로 나눈 CMNDF는 진짜 첫 주기에서 먼저 깊어집니다.
3. **문턱.** CMNDF가 0.15 아래로 떨어지는 가장 짧은 지연을 고르고, 그 골의 바닥까지 내려갑니다. 여기까지 오지 않으면 음이 없다고 봅니다. 그래서 무음과 흰 소음은 음표가 되지 않습니다.
4. **포물선 보간.** 바닥 좌우 세 점으로 주기를 샘플 단위보다 잘게 읽습니다. 주파수 오차가 센트 단위로 줄어듭니다.

분석 창은 2048샘플입니다. 음이 켜지고 꺼지는 순간은 창 한가운데 512샘플의 크기로 판단합니다. 음높이 창만 쓰면 앞 음이 창에 남아 반복음이 한 음으로 붙습니다.

44,100Hz에서 가운데 창 하나를 재었습니다.

| 신호 | 절대 오차 중앙값 | 가장 큰 오차 |
| --- | ---: | ---: |
| 깨끗한 사인파 14개, 82–1,568Hz | 0.04센트 | 1.08센트 |
| 신호 대 잡음비 30dB | 0.34센트 | 0.41센트 |
| 신호 대 잡음비 20dB | 1.01센트 | 1.14센트 |
| 신호 대 잡음비 10dB | 5.87센트 | 59센트 |

10dB의 59센트는 196Hz 한 번이었습니다. 소음이 크면 낮은 음이 이웃 음 쪽으로 붙을 수 있습니다. 440Hz는 220Hz나 880Hz로 떨어지지 않았습니다. 무음은 음이 아니고, 흰 소음 12덩이 중 음으로 받아들인 것은 3개 미만이었습니다.

같은 조건(120 BPM, 다장조, 8분음표 격자)에서 학교종, 나비야, 다장조 음계는 음이름과 음표 길이가 원곡과 같게 나왔습니다. 음계 한가운데의 쉼표도 쉼표로 남았습니다.

## 음표로 나누기

흔들린 프레임은 중앙값으로 눌러 주고, 40ms보다 짧은 구멍은 앞뒤 음이 비슷할 때만 메웁니다. 90센트보다 크게 뛰면 새 음으로 나눕니다. 각 음의 음높이는 가운데 구간의 중앙값입니다.

그다음 고른 조의 음계에서 가장 가까운 음으로 붙입니다. 거리가 같으면 더 낮은 음입니다. 반음계를 고르면 붙이지 않습니다. 시간은 빠르기의 8분음표 또는 16분음표 격자에 맞추고, 빈자리는 쉼표가 됩니다. 마디는 4/4로 채웁니다.

직접 고친 뒤에는 빠르기나 조를 바꿔도 그 수정이 바로 지워지지 않습니다. `다시 채보`를 누르면 들은 소리부터 다시 맞춥니다.

## 배운 점

- 차이 함수만으로는 옥타브 실수를 막기 어렵습니다. 누적 평균으로 나눈 뒤에야 가장 짧은 주기가 이깁니다.
- 보간 전에는 주파수가 샘플 격자에 묶입니다. 세 점으로 포물선을 그리면 깨끗한 사인파가 1센트 안쪽으로 들어왔습니다.
- 음높이와 크기는 다른 창으로 재야 합니다. 긴 창은 낮은 음에 필요하고, 짧은 창은 음이 바뀌는 순간에 필요합니다.
- 조에 붙이면 학교종 같은 선율은 단정해지지만, 일부러 낸 반음은 사라질 수 있습니다. 그래서 반음계 옵션과 클릭 수정을 넣었습니다.
- 10dB처럼 시끄러운 낮은 음은 알고리즘이 맞아도 악보에서는 한 음 옆이 될 수 있습니다. 문턱을 숫자로 적어 두지 않으면 이런 한계가 안 보입니다.
- AudioWorklet은 소리를 놓치지 않게 받고, 음높이 함수는 브라우저 밖에 두면 테스트가 쉬워집니다.

## 실행

Node.js 22가 필요합니다.

```bash
npm install
npm run dev
```

개발 주소는 `http://localhost:5173/whistle-to-score/` 입니다. 배포 경로와 같게 두었습니다.

```bash
npm test          # 음높이, 채보, MIDI, MusicXML
npm run build
npm run test:e2e  # 브라우저에서 예시 곡, 수정, 저장, 마이크
npm run capture   # docs/hero.png 와 docs/frames 를 다시 찍습니다
```

예시 음원은 `npm run generate:demos`로 다시 만들 수 있습니다. 학교종, 나비야, 다장조 음계를 사인파로 그린 WAV입니다. `docs/demo.gif`는 캡처한 프레임을 ffmpeg로 이어 붙인 것입니다.

`main`에 올리면 테스트 워크플로와 Pages 워크플로가 따로 돕니다. 배포는 빌드한 `dist`를 올린 뒤 다음 잡에서 Pages로 보냅니다. 주소는 [https://lewis1106king.github.io/whistle-to-score/](https://lewis1106king.github.io/whistle-to-score/) 이고, Vite `base`는 `/whistle-to-score/` 입니다.

## 크레딧

- 음높이: Alain de Cheveigné, Hideki Kawahara. “YIN, a fundamental frequency estimator for speech and music.” JASA, 2002.
- 악보 그리기: [VexFlow](https://github.com/vexflow/vexflow) (MIT). 음표 글꼴 Bravura는 Steinberg, Academico는 VexFlow Fonts. 둘 다 SIL Open Font License 1.1.
- 글꼴: [Pretendard](https://github.com/orioncactus/pretendard), 길형진. SIL Open Font License 1.1. 안내문은 `src/fonts/NOTICE`에 있습니다.
- 예시 곡: 학교종, 나비야는 한국 동요입니다. 음계는 다장조를 오르내리는 연습 선율입니다.
- 저장 형식: 표준 MIDI 파일. 프로그램 번호 78은 General MIDI의 휘슬입니다. MusicXML 4.0은 파트와이즈입니다.

코드는 [MIT](LICENSE)입니다.
