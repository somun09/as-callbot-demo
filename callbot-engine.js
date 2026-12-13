/*!
 * callbot-engine.js — 식기세척기 AS·소모품 AI 상담원 규칙 엔진
 * ---------------------------------------------------------------
 * 서버(OpenAI Realtime) 없이도 브라우저에서 그대로 동작하는 대화 엔진입니다.
 *  - 고장 증상 분류 + 1차 자가점검 안내
 *  - AS 접수 / 소모품 주문 슬롯 필링(멀티턴)
 *  - 접수 내역(티켓) 생성
 * 브라우저에서는 window.CallbotEngine, Node에서는 globalThis.CallbotEngine 로 노출됩니다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CallbotEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ──────────────────────────── 1. 증상 카탈로그 ──────────────────────────── */

  const SYMPTOMS = [
    {
      key: 'leak',
      label: '누수(물이 샘)',
      urgency: '긴급',
      keywords: ['누수', '물이 새', '물이새', '물샘', '새고 있', '새요', '바닥에 물', '물이 흘러', '물이 떨어져'],
      selfCheck: {
        title: '누수 안전 조치',
        steps: [
          '지금 바로 기기 사용을 멈추고 전원을 꺼 주세요.',
          '급수밸브(수도 꼭지)를 잠가 물 공급을 끊어 주세요.',
          '바닥에 고인 물은 마른 수건으로 닦아 주세요.',
        ],
        question:
          '누수는 안전 문제라 자가점검보다 출장 점검이 우선입니다. 바로 출장 접수를 도와드릴까요?',
        allowSelfCheck: false,
      },
    },
    {
      key: 'drain',
      label: '배수 불량(물이 안 내려감)',
      urgency: '보통',
      keywords: ['배수', '물이 안 빠', '물이안빠', '고여', '고임', '물이 차', '물이찼', '빠지지 않'],
      selfCheck: {
        title: '거름망(배수 필터) 청소',
        steps: [
          '전원을 끄고 식기세척기 안쪽 바닥의 거름망을 시계 반대 방향으로 돌려 빼 주세요.',
          '거름망과 그 아래 고인 물에 음식물 찌꺼기가 있으면 흐르는 물에 씻어 주세요.',
          '배수 호스가 꺾이거나 무거운 물건에 눌려 있지 않은지 확인해 주세요.',
        ],
        question:
          '거름망을 청소해 보시고 물이 내려가는지 확인해 주시겠어요? 그래도 물이 고여 있으면 바로 출장 점검으로 접수해 드리겠습니다.',
      },
    },
    {
      key: 'supply_water',
      label: '급수 불량(물이 안 나옴)',
      urgency: '보통',
      keywords: ['급수', '물이 안 나', '물이안나', '물이 안 들어', '물이 없'],
      selfCheck: {
        title: '급수밸브와 수도 확인',
        steps: [
          '기기 뒤쪽 급수 호스의 밸브가 열려 있는지 확인해 주세요.',
          '싱크대 다른 수도꼭지에서도 물이 나오는지 확인해 주세요(단수 여부).',
          '급수 호스가 꺾여 있지 않은지 확인해 주세요.',
        ],
        question: '확인해 보시고도 물이 나오지 않으면 출장 점검으로 접수해 드릴까요?',
      },
    },
    {
      key: 'power',
      label: '전원·작동 불량',
      urgency: '보통',
      keywords: ['전원', '안 켜', '안켜', '작동이 안', '작동 안', '시작이 안', '멈춰', '꺼져', '차단기', '버튼이 안'],
      selfCheck: {
        title: '전원과 차단기 확인',
        steps: [
          '차단기(두꺼비집)가 내려가 있지 않은지 확인해 주세요.',
          '문이 완전히 닫혔는지, 잠금 표시가 켜지는지 확인해 주세요.',
          '전원 버튼을 5초 이상 눌러 완전히 끈 뒤 1분 후 다시 켜 주세요.',
        ],
        question: '전원을 다시 켜 보시고 표시창이 들어오는지 확인해 주시겠어요? 그래도 안 되면 출장 접수를 도와드리겠습니다.',
      },
    },
    {
      key: 'noise',
      label: '소음·진동',
      urgency: '보통',
      keywords: ['소리', '소음', '덜컹', '진동', '시끄', '웅웅', '덜그럭'],
      selfCheck: {
        title: '수평과 식기 배열 확인',
        steps: [
          '기기가 흔들리지 않는지, 앞뒤 수평 조절 나사를 확인해 주세요.',
          '식기가 서로 부딪히거나 분사 날개에 걸리지 않게 배열해 주세요.',
          '문이 완전히 닫혔는지 확인해 주세요.',
        ],
        question: '확인해 보시고도 소리가 계속 크게 나면 출장 점검으로 접수해 드릴까요?',
      },
    },
    {
      key: 'dry',
      label: '건조 불량(물기가 남음)',
      urgency: '보통',
      keywords: ['건조', '물기', '마르지', '축축', '젖어'],
      selfCheck: {
        title: '린스 잔량과 건조 설정 확인',
        steps: [
          '린스(헹굼 보조제)가 부족하지 않은지 확인해 주세요. 부족하면 물기가 남기 쉽습니다.',
          '건조 모드가 켜져 있는지 확인해 주세요.',
          '운전이 끝난 뒤 문을 바로 열면 물기가 남습니다. 30분 정도 두었다가 여세요.',
        ],
        question:
          '린스가 부족한 경우가 많습니다. 린스도 함께 보내드릴까요? 그래도 건조가 안 되면 출장 점검으로 접수해 드리겠습니다.',
      },
    },
    {
      key: 'heat',
      label: '히터·온수 불량(물이 안 데워짐)',
      urgency: '보통',
      keywords: ['히터', '온수', '물이 안 데워', '안 데워', '찬물', '미지근', '온도가 안'],
      selfCheck: {
        title: '온수 설정과 전원 확인',
        steps: [
          '온수 세척 모드가 선택되어 있는지 확인해 주세요.',
          '전원을 5초 이상 껐다가 다시 켜 주세요.',
          '표시창에 에러코드가 뜨면 코드를 확인해 주세요.',
        ],
        question: '확인해 보시고도 물이 데워지지 않으면 히터 점검을 위해 출장 접수를 도와드릴까요?',
      },
    },
    {
      key: 'wash',
      label: '세척 불량(식기가 안 씻김)',
      urgency: '보통',
      keywords: ['안 씻', '안씻', '깨끗하지', '세척이', '기름때', '찌꺼기가 남'],
      selfCheck: {
        title: '분사 날개와 세제 확인',
        steps: [
          '분사 날개(노즐)가 돌아가는지, 음식물에 걸려 있지 않은지 확인해 주세요.',
          '세제 투입구에 세제가 충분한지, 린스 잔량을 확인해 주세요.',
          '거름망을 청소하고 식기를 겹치지 않게 배열해 주세요.',
        ],
        question: '확인해 보시고도 세척이 안 되면 출장 점검으로 접수해 드릴까요?',
      },
    },
    {
      key: 'door',
      label: '도어·문 잠김 문제',
      urgency: '보통',
      keywords: ['문이', '도어', '열리지', '닫히지', '잠기'],
      selfCheck: {
        title: '도어 잠금 장치 확인',
        steps: [
          '문을 끝까지 밀어 닫았을 때 잠금 소리가 나는지 확인해 주세요.',
          '문 틈에 식기나 이물질이 끼어 있지 않은지 확인해 주세요.',
          '운전 중에는 안전 잠금이 걸려 문이 열리지 않습니다. 정지 후 1~2분 기다려 주세요.',
        ],
        question: '확인해 보시고도 문이 잠기지 않으면 출장 접수를 도와드릴까요?',
      },
    },
    {
      key: 'error_code',
      label: '에러코드 표시',
      urgency: '보통',
      keywords: ['에러', '오류', '코드', '표시창'],
      selfCheck: {
        title: '에러코드 확인',
        steps: [
          '표시창에 뜬 에러코드를 확인해 주세요.',
          '전원을 5초 이상 껐다가 다시 켜서 코드가 계속 뜨는지 확인해 주세요.',
        ],
        question: '에러코드가 계속 표시되면 출장 점검으로 접수해 드리겠습니다. 접수해 드릴까요?',
      },
    },
    {
      key: 'etc',
      label: '기타 고장',
      urgency: '보통',
      keywords: [],
      selfCheck: {
        title: '기본 확인',
        steps: ['전원을 5초 이상 꺼졌다 켜 주세요.', '문이 완전히 닫혔는지 확인해 주세요.'],
        question: '그래도 같은 증상이면 출장 점검으로 접수해 드리겠습니다. 접수해 드릴까요?',
      },
    },
  ];

  /* ──────────────────────────── 2. 소모품 카탈로그 ──────────────────────────── */

  const SUPPLY_ITEMS = [
    { key: 'rinse', name: '린스(헹굼 보조제)', keywords: ['린스', '헹굼보조', '헹굼 보조'] },
    { key: 'detergent', name: '전용 세제', keywords: ['세제', '분말세제', '액체세제'] },
    { key: 'salt', name: '전용 소금', keywords: ['소금', '재생소금', '전용소금'] },
    { key: 'cleaner', name: '세정제(기기 세척용)', keywords: ['세정제', '클리너', '세척제', '청소제'] },
    { key: 'filter', name: '거름망(필터)', keywords: ['거름망', '필터'] },
    { key: 'kit', name: '소모품 세트', keywords: ['세트', '소모품 일체', '풀세트'] },
  ];

  /* ──────────────────── 2-1. 증상별 예상 수리 내역·소요 시간 ──────────────────── */

  // 표시 코드의 의미는 제조사·모델마다 달라서, 방문 점검에서 확정한다는 전제로 씁니다.
  const CODE_NOTE = '표시 코드의 의미는 제조사·모델에 따라 다를 수 있어, 방문 점검에서 최종 확인합니다.';

  const ERROR_CODES = {
    E1: {
      symptomKey: 'supply_water',
      label: '급수·수위 이상',
      expectedRepairDetail: '급수 밸브·급수 호스 개방 상태 확인, 급수 필터(스크린) 막힘 세척, 수위 센서 접점 점검',
      estimatedDuration: '약 30~50분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~50분',
      likelyParts: ['급수 호스', '수위 센서(이상 시)'],
    },
    E2: {
      symptomKey: 'drain',
      label: '배수 지연',
      expectedRepairDetail: '거름망·배수 필터 분해 세척, 배수 호스 꺾임·막힘 확인, 배수 펌프 동작 점검',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['배수 필터', '배수 펌프(이상 시)'],
    },
    E3: {
      symptomKey: 'heat',
      label: '히터·온도 센서 이상',
      expectedRepairDetail: '히터 저항과 온도 퓨즈 측정, 온도 센서·제어 보드 점검, 단선 시 히터 교체',
      estimatedDuration: '약 50~70분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 50~70분',
      likelyParts: ['히터', '온도 센서', '온도 퓨즈'],
    },
    E4: {
      symptomKey: 'drain',
      label: '배수·수위 센서 이상',
      expectedRepairDetail: '배수 호스·배수 펌프 막힘 점검, 수위 센서 단선 확인, 거름망 분해 세척 후 배수 시험',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['배수 필터', '수위 센서(이상 시)', '배수 펌프(이상 시)'],
    },
    E5: {
      symptomKey: 'leak',
      label: '누수 감지',
      urgency: '긴급',
      expectedRepairDetail: '누수 감지 센서 확인, 급수·배수 호스 연결부와 도어 패킹 점검, 누수 부위 실링 교체',
      estimatedDuration: '약 60~90분',
      estimatedVisitWindow: '접수 후 4시간 이내 우선 방문(영업시간 기준) · 현장 작업 약 60~90분',
      likelyParts: ['도어 패킹', '호스 연결 패킹', '누수 센서(이상 시)'],
    },
    E6: {
      symptomKey: 'door',
      label: '도어 잠금 이상',
      expectedRepairDetail: '도어 힌지·잠금 후크 정렬, 잠금 스위치 접점 점검, 후크 손상 시 교체',
      estimatedDuration: '약 30~40분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~40분',
      likelyParts: ['도어 잠금 후크', '잠금 스위치'],
    },
    E7: {
      symptomKey: 'wash',
      label: '순환 모터 이상',
      expectedRepairDetail: '순환 펌프·모터 동작 점검, 분사 날개 회전 확인, 모터 이상 시 교체',
      estimatedDuration: '약 50~70분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 50~70분',
      likelyParts: ['순환 펌프', '분사 날개'],
    },
    E9: {
      symptomKey: 'etc',
      label: '통신·제어 보드 이상',
      expectedRepairDetail: '제어 보드 전원·통신 커넥터 점검, 센서 배선 확인, 보드 이상 시 교체',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['제어 보드(이상 시)', '센서 배선'],
    },
    IE: {
      symptomKey: 'supply_water',
      label: '급수 이상',
      expectedRepairDetail: '급수 밸브·급수 호스 확인, 급수 필터 세척, 수위 센서 점검',
      estimatedDuration: '약 30~50분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~50분',
      likelyParts: ['급수 호스', '수위 센서(이상 시)'],
    },
    OE: {
      symptomKey: 'drain',
      label: '배수 이상',
      expectedRepairDetail: '거름망·배수 필터 세척, 배수 호스 막힘 확인, 배수 펌프 점검',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['배수 필터', '배수 펌프(이상 시)'],
    },
    FE: {
      symptomKey: 'leak',
      label: '넘침·누수 감지',
      urgency: '긴급',
      expectedRepairDetail: '넘침 센서와 배수 계통 점검, 도어 패킹·호스 연결부 확인, 누수 부위 실링 교체',
      estimatedDuration: '약 60~90분',
      estimatedVisitWindow: '접수 후 4시간 이내 우선 방문(영업시간 기준) · 현장 작업 약 60~90분',
      likelyParts: ['도어 패킹', '넘침 센서', '호스 연결 패킹'],
    },
  };

  const DIAGNOSIS = {
    drain: {
      expectedRepairDetail: '거름망·배수 필터 분해 세척, 배수 펌프 이물 제거와 임펠러 점검, 배수 호스 연결부·꺾임 점검 (펌프 손상 시 교체)',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['배수 필터', '배수 펌프(손상 시)'],
    },
    supply_water: {
      expectedRepairDetail: '급수 밸브·급수 호스 개방 상태 확인, 급수 필터(스크린) 세척, 수위 센서 동작 점검',
      estimatedDuration: '약 30~50분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~50분',
      likelyParts: ['급수 호스', '수위 센서(이상 시)'],
    },
    leak: {
      expectedRepairDetail: '급수·배수 호스 연결부와 도어 패킹 점검, 누수 부위 실링 교체, 누수 감지 센서 확인',
      estimatedDuration: '약 60~90분',
      estimatedVisitWindow: '접수 후 4시간 이내 우선 방문(영업시간 기준) · 현장 작업 약 60~90분',
      likelyParts: ['도어 패킹', '호스 연결 패킹', '누수 센서(이상 시)'],
    },
    power: {
      expectedRepairDetail: '전원 코드·차단기·도어 잠금 스위치 점검, 메인 컨트롤 보드 전원부 확인 (보드 이상 시 교체)',
      estimatedDuration: '약 30~50분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~50분',
      likelyParts: ['도어 잠금 스위치', '컨트롤 보드(이상 시)'],
    },
    noise: {
      expectedRepairDetail: '수평 조절과 모터 고정부 점검, 분사 날개·펌프 베어링 소음 확인, 이물 제거',
      estimatedDuration: '약 20~40분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 20~40분',
      likelyParts: ['수평 조절 나사', '순환 펌프 베어링(이상 시)'],
    },
    dry: {
      expectedRepairDetail: '히터·온도 센서 저항 측정, 건조 팬과 송풍구 막힘 점검, 린스 공급 장치 확인 (히터 이상 시 교체)',
      estimatedDuration: '약 50~70분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 50~70분',
      likelyParts: ['히터(이상 시)', '온도 센서', '린스 공급관'],
    },
    heat: {
      expectedRepairDetail: '히터 저항·온도 퓨즈 측정, 온도 센서와 제어 보드 점검, 히터 단선 시 교체',
      estimatedDuration: '약 50~70분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 50~70분',
      likelyParts: ['히터', '온도 센서', '온도 퓨즈'],
    },
    wash: {
      expectedRepairDetail: '분사 날개 회전과 노즐 막힘 점검·세척, 급수 필터·거름망 청소, 세제 투입구 점검',
      estimatedDuration: '약 30~50분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~50분',
      likelyParts: ['분사 날개', '급수 필터'],
    },
    door: {
      expectedRepairDetail: '도어 힌지·잠금 후크 정렬, 잠금 스위치 접점 점검, 후크 손상 시 교체',
      estimatedDuration: '약 30~40분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 30~40분',
      likelyParts: ['도어 잠금 후크', '잠금 스위치'],
    },
    error_code: {
      expectedRepairDetail: '표시된 에러코드 기준으로 센서·제어 계통 점검, 필요 부품은 방문 시 확정',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['센서·제어 부품(방문 시 확정)'],
    },
    etc: {
      expectedRepairDetail: '증상 재현 후 급수·배수·전원 계통 순차 점검, 필요 부품은 방문 시 확정',
      estimatedDuration: '약 40~60분',
      estimatedVisitWindow: '접수 후 영업일 기준 1~2일 내 방문 · 현장 작업 약 40~60분',
      likelyParts: ['방문 점검 후 확정'],
    },
  };

  const PHONE_RE = /(0\d{1,2})[-.\s]?(\d{3,4})[-.\s]?(\d{4})/;
  const KOR_NUM = {
    '한': 1, '일': 1, '두': 2, '이': 2, '세': 3, '삼': 3, '네': 4, '사': 4,
    '다섯': 5, '오': 5, '여섯': 6, '육': 6, '일곱': 7, '칠': 7, '여덟': 8, '팔': 8,
    '아홉': 9, '구': 9, '열': 10, '스무': 20,
  };

  function normalizePhone(text) {
    const m = String(text || '').match(PHONE_RE);
    if (m) return [m[1], m[2], m[3]].join('-');
    const digits = String(text || '').replace(/[^0-9]/g, '');
    if (digits.length >= 9 && digits.length <= 11 && digits.startsWith('0')) {
      if (digits.length === 10) return digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
      if (digits.length === 11) return digits.slice(0, 3) + '-' + digits.slice(3, 7) + '-' + digits.slice(7);
      return digits;
    }
    return null;
  }

  function detectErrorCode(text) {
    const t = String(text || '').toUpperCase();
    const m = t.match(/(?:^|[^A-Z0-9])(E\d{1,2}|IE|OE|FE|LE|CE|5B|4E)(?:[^A-Z0-9]|$)/);
    if (m) return m[1];
    const k = t.match(/에러\s*코드?\s*(?:는|가|번호)?\s*([A-Z0-9]{1,3})/);
    return k ? k[1] : null;
  }

  function normalizeErrorCode(code) {
    const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!c || c.length > 3) return '';
    if (!/^[A-Z]{1,2}\d{0,2}$/.test(c)) return '';
    return c;
  }

  /** 증상(키·라벨·자유 발화)과 에러코드로 예상 수리 내역·소요 시간을 돌려줍니다. */
  function diagnose(input, errorCode) {
    const raw = String(input || '').trim();
    const code = normalizeErrorCode(errorCode) || normalizeErrorCode(detectErrorCode(raw));
    const direct = SYMPTOMS.find((s) => s.key === raw || s.label === raw);
    let key = direct ? direct.key : (detectSymptom(raw) || {}).key || 'etc';
    const codeInfo = code ? ERROR_CODES[code] : null;
    if (codeInfo && (key === 'error_code' || key === 'etc')) key = codeInfo.symptomKey;
    const base = DIAGNOSIS[key] || DIAGNOSIS.etc;
    const symptom = SYMPTOMS.find((s) => s.key === key) || SYMPTOMS.find((s) => s.key === 'etc');
    const detail = (codeInfo && codeInfo.expectedRepairDetail) || base.expectedRepairDetail;
    const duration = (codeInfo && codeInfo.estimatedDuration) || base.estimatedDuration;
    const window = (codeInfo && codeInfo.estimatedVisitWindow) || base.estimatedVisitWindow;
    const parts = (codeInfo && codeInfo.likelyParts) || base.likelyParts;
    return {
      symptomKey: key,
      symptomLabel: symptom.label,
      errorCode: code,
      urgency: (codeInfo && codeInfo.urgency) || symptom.urgency,
      expectedRepairDetail: detail,
      estimatedDuration: duration,
      estimatedVisitWindow: window,
      likelyParts: parts.slice(),
      codeNote: code ? CODE_NOTE : '',
    };
  }

  function toE164(phone) {
    const digits = String(phone || '').replace(/[^0-9+]/g, '');
    if (!digits) return '';
    if (digits.startsWith('+')) return digits;
    if (digits.startsWith('82')) return '+' + digits;
    if (digits.startsWith('0')) return '+82' + digits.slice(1);
    return digits;
  }

  /** 접수 완료 문자(고객이 받는 그대로)를 만듭니다. 서버 발송과 웹 데모 미리보기가 같은 문구를 씁니다. */
  function composeSmsNotification(ticket, options) {
    const opts = options || {};
    const brand = opts.brand || opts.serviceName || '식기세척기 서비스센터';
    const servicePhone = opts.servicePhone || '02-6940-2480';
    const lines = [];
    if (ticket.type === 'supply') {
      lines.push(`[${brand}] 소모품 주문이 접수되었습니다.`);
      lines.push(`접수번호: ${ticket.id}`);
      lines.push(`품목: ${ticket.item} ${ticket.quantity}개`);
      if (ticket.store_name) lines.push(`받는 곳: ${ticket.store_name}${ticket.customer_name ? ' / ' + ticket.customer_name : ''}`);
      if (ticket.address) lines.push(`배송지: ${ticket.address}`);
      lines.push(`배송 안내: ${ticket.estimatedDelivery || '영업일 기준 1~2일 내 출고 예정 (재고 확인 후 확정)'}`);
      if (ticket.preferred_time) lines.push(`희망 배송: ${ticket.preferred_time}`);
      lines.push('결제 방법은 담당자가 별도 안내드립니다.');
    } else {
      lines.push(`[${brand}] 출장 AS 접수가 완료되었습니다.`);
      lines.push(`접수번호: ${ticket.id}`);
      lines.push(`증상: ${ticket.symptom}${ticket.error_code ? ' (' + ticket.error_code + ')' : ''}`);
      lines.push(`예상 수리 내역: ${ticket.expectedRepairDetail || '방문 점검 후 확정'}`);
      lines.push(`예상 소요 시간: ${ticket.estimatedDuration || '약 40~60분'}`);
      lines.push(`방문 안내: ${ticket.estimatedVisitWindow || '기사님이 확정 연락드립니다'}`);
      if (ticket.preferred_time) lines.push(`희망 방문: ${ticket.preferred_time}`);
      if (ticket.address) lines.push(`방문지: ${ticket.address}${ticket.store_name ? ' (' + ticket.store_name + ')' : ''}`);
      lines.push(ticket.urgency === '긴급'
        ? '긴급 접수로 우선 배정되며, 기사님이 곧 연락드립니다.'
        : '담당 기사님이 방문 전 확정 연락드립니다.');
    }
    lines.push(`문의: ${servicePhone}`);
    const body = lines.join('\n');
    const chars = Array.from(body).length;
    return {
      to: toE164(ticket.phone) || ticket.phone || '',
      body,
      chars,
      // 한글(UCS-2) 문자는 70자 단위로 나뉩니다. Twilio는 넘치면 자동 분할 발송합니다.
      segments: Math.max(1, Math.ceil(chars / 70)),
    };
  }

  function detectSymptom(text) {
    const src = String(text || '');
    const low = src.toLowerCase();
    let best = null;
    for (const s of SYMPTOMS) {
      if (!s.keywords.length) continue;
      for (const kw of s.keywords) {
        if (low.includes(kw.toLowerCase())) {
          if (!best) best = s;
          // 누수는 항상 최우선(긴급)
          if (s.urgency === '긴급') best = s;
        }
      }
    }
    const errorCode = detectErrorCode(src);
    if (!best && errorCode) best = SYMPTOMS.find((s) => s.key === 'error_code');
    if (!best && /고장|수리|as|에이에스|점검|출장/i.test(src)) best = SYMPTOMS.find((s) => s.key === 'etc');
    if (!best) return null;
    return { ...best, errorCode: errorCode || null };
  }

  function detectSupplyItem(text) {
    const src = String(text || '');
    let hit = null;
    for (const it of SUPPLY_ITEMS) {
      for (const kw of it.keywords) {
        if (src.includes(kw)) hit = it; // 뒤에 나온 품목이 최종 선택되도록
      }
    }
    return hit;
  }

  function detectQuantity(text) {
    const src = String(text || '');
    const m = src.match(/(\d+)\s*(통|개|병|봉|박스|팩|세트|ea)/i);
    if (m) return Math.min(20, Math.max(1, parseInt(m[1], 10)));
    for (const [k, v] of Object.entries(KOR_NUM)) {
      if (new RegExp(k + '\\s*(통|개|병|봉|박스|팩|세트)').test(src)) return v;
    }
    return null;
  }

  const STORE_SUFFIX = '(?:식당|분식|김밥|국밥|돈까스|치킨|카페|커피|베이커리|빵집|편의점|마트|호텔|펜션|급식|주방|레스토랑|식자재|푸드|매장|지점|본점|점)';

  function detectStoreName(text) {
    const src = String(text || '');
    const labeled = src.match(/(?:매장명?|상호|가게 이름|사업자명?)(?:은|는|이|가)?\s*([가-힣A-Za-z0-9()\s]{2,25}?)(?:입니다|이에요|예요|,|\.|$)/);
    if (labeled) return labeled[1].trim();
    const withSuffix = src.match(new RegExp('([가-힣A-Za-z0-9]{1,15}\\s?' + STORE_SUFFIX + ')'));
    if (withSuffix) return withSuffix[1].trim();
    return null;
  }

  function detectCustomerName(text) {
    const src = String(text || '');
    const store = detectStoreName(src);
    const m =
      src.match(/(?:저는|제 이름은|이름은|성함은|담당자(?:는|가|분은)?|사장님은)\s*([가-힣]{2,4})(?:입니다|이에요|예요|이고|,|\.|$|\s)/) ||
      src.match(/([가-힣]{2,3})\s*(?:입니다|이에요|예요)/);
    if (!m) return null;
    const name = m[1].trim();
    // 매장 이름의 일부를 사람 이름으로 잘못 잡지 않도록 방지
    if (store && (store.includes(name) || name.includes(store))) return null;
    if (/(식당|김밥|치킨|카페|호텔|마트|편의점|분식|국밥|빵|푸드|주방)$/.test(name)) return null;
    return name;
  }

  function stripTail(s) {
    return String(s || '').trim().replace(/\s*(입니다|이에요|예요|이요|요)$/, '').trim();
  }

  function detectAddress(text) {
    const src = String(text || '');
    const metro = src.match(
      /((?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[가-힣\s]*?(?:시|도)?[^,.\n]{0,60}?(?:\d+(?:-\d+)?\s*(?:번길|로|길|동|가)?|동|읍|면)[^,.\n]{0,30})/
    );
    if (metro) return stripTail(metro[1].replace(/\s+/g, ' '));
    const road = src.match(/([가-힣A-Za-z0-9\s]{2,30}(?:로|길)\s*\d+(?:-\d+)?[^,.\n]{0,30}(?:\d+층|\d+호)?)/);
    if (road) return stripTail(road[1].replace(/\s+/g, ' '));
    return null;
  }

  const TIME_WORDS = {
    today: ['오늘', '금일', '지금', '당장', '바로'],
    tomorrow: ['내일', '명일'],
    after: ['모레', '글피'],
    morning: ['오전', '아침', '오전중', '오전 중'],
    afternoon: ['오후', '점심', '낮'],
    evening: ['저녁', '퇴근 후', '밤'],
    asap: ['가능한 빨리', '최대한 빨리', '아무때나', '아무 때나', '언제든'],
  };

  function detectTime(text) {
    const src = String(text || '');
    const parts = [];
    let day = null;
    if (TIME_WORDS.after.some((w) => src.includes(w))) day = '모레';
    else if (TIME_WORDS.tomorrow.some((w) => src.includes(w))) day = '내일';
    else if (TIME_WORDS.today.some((w) => src.includes(w))) day = '오늘';
    if (day) parts.push(day);

    const hm = src.match(/(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
    if (hm) {
      let h = parseInt(hm[1], 10);
      const ampm = src.includes('오후') || src.includes('저녁') || src.includes('밤');
      const isAm = src.includes('오전') || src.includes('아침');
      if (ampm && h < 12) h += 12;
      if (isAm && h === 12) h = 0;
      if (isAm) parts.push('오전');
      else if (ampm) parts.push('오후');
      parts.push(String(h).padStart(2, '0') + ':' + String(hm[2] ? parseInt(hm[2], 10) : 0).padStart(2, '0'));
    } else if (TIME_WORDS.morning.some((w) => src.includes(w))) parts.push('오전');
    else if (TIME_WORDS.afternoon.some((w) => src.includes(w))) parts.push('오후');
    else if (TIME_WORDS.evening.some((w) => src.includes(w))) parts.push('저녁');

    if (TIME_WORDS.asap.some((w) => src.includes(w))) parts.push('가능한 빨리');
    return parts.length ? Array.from(new Set(parts)).join(' ') : null;
  }

  /* ──────────────────────────── 3. 티켓 생성 ──────────────────────────── */

  const STATUS_FLOW = ['접수', '방문예정', '완료'];

  function pad(n, w) {
    return String(n).padStart(w, '0');
  }

  function ymd(now) {
    const d = now instanceof Date ? now : new Date(now || Date.now());
    return `${d.getFullYear()}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}`;
  }

  function makeTicketId(type, now, seq) {
    const prefix = type === 'supply' ? 'SP' : 'AS';
    return `${prefix}-${ymd(now)}-${pad(seq, 3)}`;
  }

  function computeUrgency(draft) {
    if (draft.urgency) return draft.urgency;
    if (draft.type === 'supply') return '보통';
    const s = detectSymptom(draft.symptom || '');
    if (s && s.urgency === '긴급') return '긴급';
    if (/누수|물이 새|연기|탄 냄새|감전/.test(draft.symptom || '')) return '긴급';
    return '보통';
  }

  function ticketSummary(t) {
    if (t.type === 'supply') {
      return `${t.item} ${t.quantity}개 요청 · ${t.store_name}`;
    }
    return `${t.symptom}${t.error_code ? ' (' + t.error_code + ')' : ''} · ${t.model_type || '모델 미확인'} · ${t.store_name}`;
  }

  function buildTicket(draft, opts) {
    const now = (opts && opts.now) || new Date();
    const seq = (opts && opts.seq) || 1;
    const type = draft.type === 'supply' ? 'supply' : 'as';
    const t = {
      id: makeTicketId(type, now, seq),
      type,
      status: '접수',
      urgency: computeUrgency({ ...draft, type }),
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      source: (opts && opts.source) || 'ai-call',
      customer_name: draft.customer_name || '',
      store_name: draft.store_name || '',
      phone: draft.phone || '',
      address: draft.address || '',
      preferred_time: draft.preferred_time || '',
      memo: draft.memo || '',
    };
    if (type === 'as') {
      t.model_type = draft.model_type || '';
      t.symptom = draft.symptom || '';
      t.error_code = draft.error_code || '';
      t.self_check = draft.self_check || '';

      /* 증상·에러코드로 예상 수리 내역과 소요 시간을 자동 산출 */
      const diag = diagnose(draft.symptom_key || draft.symptom, draft.error_code);
      t.symptom_key = diag.symptomKey;
      t.expectedRepairDetail = diag.expectedRepairDetail;
      t.estimatedDuration = diag.estimatedDuration;
      t.estimatedVisitWindow = diag.estimatedVisitWindow;
      t.likelyParts = diag.likelyParts;
      t.diagnosisNote = diag.codeNote;
      t.urgency = draft.urgency || diag.urgency;
    } else {
      t.item = draft.item || '';
      t.quantity = Number(draft.quantity) || 1;
      t.estimatedDelivery = draft.estimatedDelivery || '영업일 기준 1~2일 내 출고 예정 (재고 확인 후 확정)';
    }
    t.summary = ticketSummary(t);
    const sms = composeSmsNotification(t);
    t.smsTo = sms.to;
    t.smsPreview = sms.body;
    t.smsSegments = sms.segments;
    t.smsStatus = t.smsStatus || 'pending';
    t.history = [{ at: t.createdAt, status: '접수', note: 'AI 상담원 접수' }];
    return t;
  }

  /* ──────────────────────────── 4. 상담 대화 상태기 ──────────────────────────── */

  const STAGES = {
    INTENT: 'intent',
    SELFCHECK: 'selfcheck',
    SELFCHECK_WAIT: 'selfcheck_wait',
    SLOTS: 'slots',
    CONFIRM: 'confirm',
    CLOSED: 'closed',
  };

  const SLOT_DEFS = {
    as: [
      { key: 'store_name', ask: '출장 방문하실 매장(사업장) 이름을 알려 주세요.' },
      { key: 'customer_name', ask: '담당자 성함을 알려 주세요.' },
      { key: 'phone', ask: '연락 가능한 휴대폰 번호를 알려 주세요.' },
      { key: 'address', ask: '방문하실 주소를 동·건물·층까지 알려 주세요.' },
      { key: 'model_type', ask: '기기 모델명이나 설치 위치를 알려 주세요. 예: 12인용 식기세척기, 주방 왼쪽.' },
      { key: 'preferred_time', ask: '희망 방문 시간을 말씀해 주세요. 예: 오늘 오후 2시, 내일 오전.' },
    ],
    supply: [
      { key: 'item', ask: '필요하신 소모품을 말씀해 주세요. 세제, 린스, 전용 소금, 세정제가 있습니다.' },
      { key: 'quantity', ask: '몇 개(통) 필요하신가요?' },
      { key: 'store_name', ask: '받으실 매장 이름을 알려 주세요.' },
      { key: 'customer_name', ask: '받으실 분 성함을 알려 주세요.' },
      { key: 'phone', ask: '연락 가능한 휴대폰 번호를 알려 주세요.' },
      { key: 'address', ask: '배송받으실 주소를 동·건물·층까지 알려 주세요.' },
    ],
  };

  function emptyDraft(type) {
    const d = {
      type,
      customer_name: '',
      store_name: '',
      phone: '',
      address: '',
      preferred_time: '',
      memo: '',
    };
    if (type === 'supply') {
      d.item = '';
      d.quantity = null;
    } else {
      d.model_type = '';
      d.symptom = '';
      d.error_code = '';
      d.self_check = '';
    }
    return d;
  }

  function createSession(options) {
    const opts = options || {};
    const now = opts.now || new Date();
    const session = {
      stage: STAGES.INTENT,
      draft: null,
      symptom: null,
      askedSlot: null,
      turns: [],
      tickets: [],
      ended: false,
      greetingText:
        '안녕하세요, 식기세척기 서비스센터 AI 상담원입니다. 출장 수리 접수와 세제·린스 같은 소모품 주문을 도와드리고 있습니다. 어떤 점이 불편하신가요?',
      lastReply: '',
    };

    function reply(text, extra) {
      text = String(text).trim().replace(/[ \t]+/g, ' ');
      session.lastReply = text;
      session.turns.push({ role: 'bot', text, at: new Date().toISOString() });
      return { reply: text, stage: session.stage, ticket: (extra && extra.ticket) || null, ended: session.ended };
    }

    function askNextSlot() {
      const defs = SLOT_DEFS[session.draft.type];
      const missing = defs.find((d) => !session.draft[d.key] && session.draft[d.key] !== 0);
      if (!missing) return summarizeAndConfirm();
      session.askedSlot = missing.key;
      session.stage = STAGES.SLOTS;
      const lead = session.pendingLead || '';
      session.pendingLead = '';
      return reply(lead + missing.ask);
    }

    function summarizeAndConfirm() {
      session.stage = STAGES.CONFIRM;
      session.askedSlot = null;
      const d = session.draft;
      if (d.type === 'as') {
        return reply(
          `아래 내용으로 출장 점검을 접수하겠습니다.\n` +
            `· 매장: ${d.store_name} / 담당 ${d.customer_name}\n` +
            `· 연락처: ${d.phone}\n` +
            `· 주소: ${d.address}\n` +
            `· 기기: ${d.model_type}\n` +
            `· 증상: ${d.symptom}${d.error_code ? ' (' + d.error_code + ')' : ''}\n` +
            `· 희망 방문: ${d.preferred_time}\n` +
            `· 예상 수리: ${diagnose(d.symptom, d.error_code).expectedRepairDetail}\n` +
            `· 예상 소요: ${diagnose(d.symptom, d.error_code).estimatedDuration}\n` +
            `이대로 접수할까요?`
        );
      }
      return reply(
        `아래 내용으로 소모품 주문을 접수하겠습니다.\n` +
          `· 품목: ${d.item} ${d.quantity}개\n` +
          `· 받으실 곳: ${d.store_name} / ${d.customer_name}\n` +
          `· 연락처: ${d.phone}\n` +
          `· 주소: ${d.address}\n` +
          `이대로 접수할까요?`
      );
    }

    function finishTicket() {
      const seq = session.tickets.length + 1 + (opts.seqStart || 0);
      const ticket = buildTicket(session.draft, { now: new Date(now.getTime() + session.tickets.length * 60000), seq, source: opts.source || 'ai-call' });
      // 실제 발송은 서버(server.mjs)가 Twilio로 합니다. 웹 데모에서는 같은 문구를 미리보기로 보관합니다.
      ticket.smsStatus = ticket.smsStatus === 'sent' ? 'sent' : 'simulated';
      session.tickets.push(ticket);
      session.stage = STAGES.CLOSED;
      session.draft = null;
      const isSupply = ticket.type === 'supply';
      const smsLine = `같은 내용을 ${ticket.phone} 번호로 문자 안내드립니다.`;
      const text = isSupply
        ? `접수 완료했습니다. 접수번호는 ${ticket.id}입니다. ${ticket.item} ${ticket.quantity}개를 배송지 ${ticket.address}로 보내 드리며, ${ticket.estimatedDelivery}. ${smsLine}`
        : `접수 완료했습니다. 접수번호는 ${ticket.id}입니다. 예상 수리 내역은 ${ticket.expectedRepairDetail}, 예상 소요 시간은 ${ticket.estimatedDuration}입니다. ${smsLine} 담당 기사님이 방문 전 확정 연락을 드립니다.`;
      return reply(text + ' 추가로 도와드릴 일이 있을까요?', { ticket });
    }

    function startAs(symptom, text) {
      session.draft = emptyDraft('as');
      session.symptom = symptom;
      session.draft.symptom = symptom.label;
      session.draft.error_code = symptom.errorCode || '';

      // 대화 중 이미 알려준 정보는 미리 채워 둔다.
      const store = detectStoreName(text);
      const name = detectCustomerName(text);
      const phone = normalizePhone(text);
      const addr = detectAddress(text);
      if (store) session.draft.store_name = store;
      if (name) session.draft.customer_name = name;
      if (phone) session.draft.phone = phone;
      if (addr) session.draft.address = addr;

      const sc = symptom.selfCheck;
      session.stage = STAGES.SELFCHECK_WAIT;
      session.selfCheck = sc;

      if (sc.allowSelfCheck === false) {
        // 누수 등 긴급: 안전 안내 후 바로 접수 동의 확인
        session.pendingLead = '';
        return reply(
          `많이 놀라셨겠습니다. ${sc.steps.join(' ')} ` +
            `${sc.question}`
        );
      }
      const steps = sc.steps.map((s, i) => `${i + 1}) ${s}`).join(' ');
      return reply(`네, ${symptom.label} 증상이시군요. 먼저 ${sc.title}부터 안내드릴게요. ${steps} ${sc.question}`);
    }

    function startSupply(item) {
      session.draft = emptyDraft('supply');
      if (item) {
        session.draft.item = item.name;
      }
      return askNextSlot();
    }

    function fillSlot(text) {
      const d = session.draft;
      const key = session.askedSlot;
      if (!key) return false;

      if (key === 'phone') {
        const p = normalizePhone(text);
        if (!p) return false;
        d.phone = p;
        return true;
      }
      if (key === 'quantity') {
        const q = detectQuantity(text);
        if (!q) return false;
        d.quantity = q;
        return true;
      }
      if (key === 'item') {
        const it = detectSupplyItem(text);
        if (!it) return false;
        d.item = it.name;
        return true;
      }
      if (key === 'address') {
        const a = detectAddress(text);
        d.address = a || stripTail(text.replace(/\s+/g, ' '));
        return !!d.address;
      }
      if (key === 'preferred_time') {
        const t = detectTime(text);
        d.preferred_time = t || text.trim();
        return !!d.preferred_time;
      }
      if (key === 'store_name') {
        d.store_name = detectStoreName(text) || text.trim().replace(/(입니다|이에요|예요)$/, '');
        return !!d.store_name;
      }
      if (key === 'customer_name') {
        d.customer_name = detectCustomerName(text) || text.trim().replace(/(입니다|이에요|예요|씨|님)$/, '');
        return !!d.customer_name;
      }
      if (key === 'model_type') {
        d.model_type = text.trim().replace(/\s*(입니다|이에요|예요|요)$/, '');
        return !!d.model_type;
      }
      return false;
    }

    function isYes(text) {
      return /(네|예|응|어|맞아|맞습니다|좋아|좋습니다|그래|접수|진행|해주|해 주|부탁|ok|오케이|ㅇㅇ|당연)/i.test(text) &&
        !/(아니|안 돼|안돼|싫|취소|잘못|틀려|아뇨)/.test(text);
    }
    function isNo(text) {
      return /(아니|아뇨|아니요|싫|취소|안 할|안할|그만|나중에)/.test(text);
    }
    function saysResolved(text) {
      return /(됐|해결|괜찮|잘 돼|잘돼|내려가|나와요|켜져요|정상|고쳐)/.test(text) &&
        !/(안 |안됐|안 됐|그래도|여전|계속|아직|안돼|안 돼)/.test(text);
    }
    function saysStillBroken(text) {
      return /(안 |안돼|안 돼|그래도|여전|계속|아직|똑같|그대로|안됐|안 됐|실패)/.test(text);
    }

    function classifyIntent(text) {
      const supplyHit = detectSupplyItem(text);
      const wantsSupply = /(소모품|주문|보내|배송|구매|사고|필요|떨어졌|부족)/.test(text) && supplyHit;
      const asHit = detectSymptom(text);
      if (wantsSupply && !(asHit && asHit.key !== 'etc')) return 'supply';
      if (asHit) return 'as';
      if (supplyHit) return 'supply';
      return 'unknown';
    }

    session.handle = function (userText) {
      const text = String(userText || '').trim();
      if (!text) return reply('다시 한 번 말씀해 주시겠어요?');
      session.turns.push({ role: 'user', text, at: new Date().toISOString() });

      if (/(끊|끊어|수고|감사합니다.*끊|그만)/.test(text) && session.stage === STAGES.CLOSED) {
        session.ended = true;
        return reply('감사합니다. 좋은 하루 보내세요.');
      }

      /* 1) 의도 파악 단계 */
      if (session.stage === STAGES.INTENT || session.stage === STAGES.CLOSED) {
        if (session.stage === STAGES.CLOSED && /(없|됐|괜찮|이상)/.test(text) && !detectSymptom(text)) {
          session.ended = true;
          return reply('네, 필요하실 때 다시 연락 주세요. 감사합니다.');
        }
        const intent = classifyIntent(text);
        if (intent === 'as') return startAs(detectSymptom(text) || SYMPTOMS.find((s) => s.key === 'etc'), text);
        if (intent === 'supply') {
          const item = detectSupplyItem(text);
          const q = detectQuantity(text);
          session.draft = emptyDraft('supply');
          if (item) session.draft.item = item.name;
          if (q) session.draft.quantity = q;
          // 첫 발화에 이미 알려준 수령 정보도 미리 채운다.
          const store = detectStoreName(text);
          const name = detectCustomerName(text);
          const phone = normalizePhone(text);
          const addr = detectAddress(text);
          if (store) session.draft.store_name = store;
          if (name) session.draft.customer_name = name;
          if (phone) session.draft.phone = phone;
          if (addr) session.draft.address = addr;
          if (item && q) session.pendingLead = `${item.name} ${q}개로 알겠습니다. `;
          return askNextSlot();
        }
        return reply(
          '죄송합니다, 잘 못 알아들었습니다. 출장 수리(AS) 접수인지, 세제·린스 같은 소모품 주문인지 말씀해 주시겠어요?'
        );
      }

      /* 2) 자가점검 안내 후 응답 */
      if (session.stage === STAGES.SELFCHECK_WAIT) {
        if (isNo(text) && /취소|그만|안 할|안할|나중/.test(text)) {
          session.ended = true;
          return reply('네, 필요하실 때 다시 연락 주세요. 감사합니다.');
        }
        if (saysResolved(text) && !saysStillBroken(text)) {
          session.stage = STAGES.CLOSED;
          return reply(
            '다행입니다. 조치가 잘 되었다니 좋습니다. 같은 증상이 다시 생기면 연락 주세요. 추가로 도와드릴 일이 있을까요?'
          );
        }
        if (saysStillBroken(text) || /그냥|바로|출장만|접수만|출장 와|기사/.test(text)) {
          session.pendingLead = '확인 감사합니다. ';
          return askNextSlot();
        }
        if (/(해볼|해 볼|해보겠|해 보겠|해보고|알겠|확인해)/.test(text)) {
          return reply(
            '네, 확인해 보시고 결과를 알려 주세요. 그대로 고장이면 바로 출장 접수로 넘어가겠습니다.'
          );
        }
        if (isYes(text)) {
          session.pendingLead = '네, 알겠습니다. ';
          return askNextSlot();
        }
        // 애매한 경우: 접수 의사로 간주하고 이어서 진행
        session.pendingLead = '네, 알겠습니다. ';
        return askNextSlot();
      }

      /* 3) 슬롯 채우기 */
      if (session.stage === STAGES.SLOTS) {
        if (isNo(text) && /취소|그만|안 할|안할/.test(text)) {
          session.ended = true;
          session.stage = STAGES.CLOSED;
          return reply('접수를 취소했습니다. 필요하실 때 다시 연락 주세요.');
        }
        // 발화에 여러 정보가 섞여 있으면 한 번에 채운다.
        const d = session.draft;
        const name = detectCustomerName(text);
        const store = detectStoreName(text);
        const phone = normalizePhone(text);
        const addr = detectAddress(text);
        const time = detectTime(text);
        const qty = detectQuantity(text);
        const item = detectSupplyItem(text);

        const filled = [];
        if (!d.store_name && store) { d.store_name = store; filled.push('store_name'); }
        if (!d.customer_name && name) { d.customer_name = name; filled.push('customer_name'); }
        if (!d.phone && phone) { d.phone = phone; filled.push('phone'); }
        if (!d.address && addr) { d.address = addr; filled.push('address'); }
        if (!d.preferred_time && time) { d.preferred_time = time; filled.push('preferred_time'); }
        if (d.type === 'supply') {
          if (!d.item && item) { d.item = item.name; filled.push('item'); }
          if (!d.quantity && qty) { d.quantity = qty; filled.push('quantity'); }
        }

        if (filled.length === 0) {
          // 현재 질문한 항목은 관대하게 그대로 받아 준다.
          if (!fillSlot(text)) {
            const def = SLOT_DEFS[d.type].find((s) => s.key === session.askedSlot);
            const hint =
              session.askedSlot === 'phone' ? ' 연락처는 010-0000-0000 형식으로 말씀해 주세요.'
                : session.askedSlot === 'quantity' ? ' 개수를 숫자로 말씀해 주세요.'
                  : '';
            return reply(`죄송합니다, 다시 한 번 알려 주시겠어요? ${def ? def.ask : ''}${hint}`.trim());
          }
        } else if (session.askedSlot && !filled.includes(session.askedSlot) && !d[session.askedSlot]) {
          // 여러 개를 채웠지만 질문했던 항목이 비어 있으면 그 항목을 계속 묻는다.
        }
        return askNextSlot();
      }

      /* 4) 최종 확인 */
      if (session.stage === STAGES.CONFIRM) {
        if (isYes(text)) return finishTicket();
        if (isNo(text)) {
          session.stage = STAGES.SLOTS;
          session.askedSlot = 'store_name';
          return reply('어떤 내용을 고칠까요? 매장명부터 다시 말씀해 주시면 수정해서 접수하겠습니다.');
        }
        // 수정 발화: 항목별로 반영
        const d = session.draft;
        const changes = [];
        const phone = normalizePhone(text);
        if (phone) { d.phone = phone; changes.push('연락처'); }
        const time = detectTime(text);
        if (time) { d.preferred_time = time; changes.push('방문 시간'); }
        const qty = detectQuantity(text);
        if (qty && d.type === 'supply') { d.quantity = qty; changes.push('수량'); }
        const addr = detectAddress(text);
        if (addr) { d.address = addr; changes.push('주소'); }
        if (changes.length) {
          session.stage = STAGES.CONFIRM;
          return reply(`${changes.join(', ')}를 수정했습니다. 이대로 접수할까요?`);
        }
        return reply('네, 다시 말씀해 주세요. 내용을 수정해서 접수하겠습니다.');
      }

      return reply('죄송합니다, 다시 한 번 말씀해 주시겠어요?');
    };

    session.greeting = function () {
      session.turns.push({ role: 'bot', text: session.greetingText, at: new Date().toISOString() });
      return session.greetingText;
    };

    return session;
  }

  /* ──────────────────────────── 5. 대시보드 표시 도우미 ──────────────────────────── */

  function statusNext(status) {
    const i = STATUS_FLOW.indexOf(status);
    return i >= 0 && i < STATUS_FLOW.length - 1 ? STATUS_FLOW[i + 1] : null;
  }

  function typeLabel(type) {
    return type === 'supply' ? '소모품' : 'AS';
  }

  function relativeTime(iso, now) {
    const t = new Date(iso).getTime();
    const diff = Math.max(0, ((now ? new Date(now) : new Date()).getTime() - t) / 1000);
    if (diff < 60) return '방금';
    if (diff < 3600) return Math.floor(diff / 60) + '분 전';
    if (diff < 86400) return Math.floor(diff / 3600) + '시간 전';
    return Math.floor(diff / 86400) + '일 전';
  }

  return {
    SYMPTOMS,
    SUPPLY_ITEMS,
    STATUS_FLOW,
    STAGES,
    detectSymptom,
    detectSupplyItem,
    detectQuantity,
    detectStoreName,
    detectCustomerName,
    detectAddress,
    detectTime,
    detectErrorCode,
    normalizePhone,
    diagnose,
    normalizeErrorCode,
    composeSmsNotification,
    toE164,
    ERROR_CODES,
    DIAGNOSIS,
    buildTicket,
    makeTicketId,
    computeUrgency,
    ticketSummary,
    createSession,
    statusNext,
    typeLabel,
    relativeTime,
  };
});
