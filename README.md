# 식기세척기 AS·소모품 AI 콜봇 — 웹 데모

식기세척기 AS 접수와 소모품 주문을 AI가 전화로 받아 주는 콜봇의 **정적 웹 데모**입니다.
서버 없이 브라우저만으로 동작하며, 접수 내역은 브라우저 `localStorage`에 저장됩니다.

- 데모: https://somun09.github.io/as-callbot-demo/
- 화면: 왼쪽 = 전화 응대 시뮬레이터(타이핑·음성 인식·시나리오 자동 재생), 오른쪽 = 실시간 접수 대시보드
- 음성: Web Speech API 지원 브라우저(Chrome/Edge)에서 TTS·STT 동작

![데모 화면](preview.png)

## 구성

```
index.html        화면 + 데모 UI 로직 (접수 카드, 상태 변경, 문자 미리보기)
callbot-engine.js 규칙 엔진 (증상 분류 → 자가점검 → 슬롯 필링 → 접수 티켓 생성)
preview.png       스크린샷
```

`callbot-engine.js`는 브라우저(`window.CallbotEngine`)와 Node(`module.exports`) 양쪽에서 쓰입니다.

## 동작 방식

- 페이지가 열리면 `api/tickets`를 한 번 조회합니다. 서버가 있으면 서버 모드, 없으면 **데모 모드**로
  자동 전환되어 `localStorage`에 접수 내역을 저장합니다. 정적 호스팅에서는 항상 데모 모드입니다.
- 상단 배지에 현재 모드(`데모 모드 · 브라우저 저장`)가 표시됩니다.

## 로컬 실행

```bash
python3 -m http.server 8000     # 또는 npx serve .
# http://localhost:8000
```

## 배포

GitHub Pages(`gh-pages` 브랜치 루트)로 서비스합니다. 파일을 고친 뒤 아래처럼 푸시하면 1분 내 반영됩니다.

```bash
git push origin main               # 소스 브랜치
git push origin main:gh-pages      # 배포 브랜치 (Pages가 이 브랜치를 봅니다)
```

## 샘플 데이터 안내

시나리오 자동 재생에 쓰이는 매장·연락처·주소는 **데모용 예시**입니다. 실제 개인정보로 쓰지 마세요.
