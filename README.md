# Stitchline

**겹치는 부분을 자동으로 제거하는 스크린샷 이어붙이기 웹도구**

아이폰, 갤럭시, PC에서 찍은 연속 스크린샷을 넣으면 중복 구간을 찾아 한 장의 긴 이미지로 합칩니다. 사진은 서버로 보내지 않고 현재 브라우저에서만 처리합니다.

**[바로 사용하기](https://stitchline-local.lavenza.chatgpt.site)**

![Stitchline 미리보기](public/og.png)

## 특징

- 겹치는 구간 자동 감지 및 제거
- 경계별 수동 슬라이더 보정
- JPG, PNG, WebP 최대 12장
- PNG 또는 JPG 저장
- 모바일 터치 화면 지원
- 회원가입, 워터마크, 이미지 업로드 없음

## 사용법

1. 앞뒤 내용이 조금 겹치도록 화면을 순서대로 캡처합니다.
2. 사진을 위에서 아래 순서로 선택합니다.
3. 미리보기의 경계를 확인하고 긴 이미지를 저장합니다.

자동 감지가 확실하지 않은 경계는 슬라이더로 직접 조절할 수 있습니다.

## 개인정보

이미지 디코딩, 겹침 분석, 합치기, 저장은 모두 브라우저의 Canvas API로 처리합니다. 선택한 파일이나 결과 이미지를 서버로 전송하지 않으며 분석 도구도 사용하지 않습니다.

## 로컬 실행

```powershell
npm install
npm run dev
```

검증:

```powershell
npm test
```

## 동작 방식

인접한 두 이미지를 작은 분석용 크기로 줄인 뒤 밝기와 경계 변화량을 비교해 가장 유사한 중복 높이를 찾습니다. 실제 출력은 원본 해상도를 기준으로 다시 합치며, 브라우저의 최대 이미지 크기를 넘을 때만 비율을 유지해 축소합니다.

움직이는 영상, 광고, 고정 메뉴처럼 캡처 사이에 내용이 바뀌면 자동 감지가 틀릴 수 있습니다. 이 경우 해당 경계의 슬라이더를 조절하면 됩니다.

## English

Stitchline joins consecutive screenshots into one long image and automatically removes duplicated overlap. Everything runs locally in your browser—no uploads, accounts, watermarks, or analytics.

## License

MIT
