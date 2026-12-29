/**
 * 화성교통안전체험교육센터 고객만족도 조사 - Google Apps Script
 *
 * [핵심 기능]
 * 1. 연도별·교육과정별 자동 시트 누적 (하나의 스프레드시트 안에서 탭으로 깔끔하게 분리)
 *    예) `26년 개인택시양수`, `26년 버스양성과정`, `26년 일반기본교육(전기차)`, `26년 법정교육(버스)` ...
 *    ※ 2027년이 되면 수료날짜 기준으로 `27년 ...` 시트가 자동 생성되어 누적됩니다.
 * 2. 높은 가독성의 리포트형 시트 서식
 *    - 1행: 시트 제목 배너
 *    - 2행: 총 응답 인원 · 전체 평균 · 문항별 실시간 평균 요약 바 (상단 3행 고정)
 *    - 3행: 영역별 색상 구분 헤더 (기본정보 / 만족도점수 / 의견·개선사항) + 자동 필터
 *    - 4행~: 줄무늬 배경, 경력 "N년 M개월" 표기, 저점수(5점 이하/평균 7점 미만) 연빨강 강조,
 *           개선의견 작성 셀 연주황 강조 + 자동 줄바꿈
 * 3. `요약대시보드` 시트 자동 집계 (모든 연도·과정 시트를 한눈에 비교)
 * 4. 동시 제출 충돌 방지(LockService) + 중복 저장 방지(submissionId)
 */

var SHEET_DASHBOARD = '요약대시보드';

var GENDER_MAP = { '1': '남자', '2': '여자' };

var BIZ_EXP_MAP = {
  '1': '택시',
  '2': '버스',
  '3': '화물',
  '4': '건설기계',
  '5': '타인고용 운전',
  '6': '해당없음'
};

var TRANSFER_MAP = {
  '1': '사전계약 체결',
  '2': '즉시~1개월 이내',
  '3': '3개월 이내',
  '4': '6개월 이내',
  '5': '1년 이내',
  '6': '양수시점 미정'
};

var SHORT_Q_HEADERS = [
  '①목적\n부합',
  '②미래\n가치',
  '③타기관\n대비',
  '④이용\n편의',
  '⑤직원\n친절',
  '⑥정보\n안내',
  '⑦시설\n쾌적',
  '⑧긍정\n인식',
  '⑨최선\n서비스',
  '⑩전반\n만족'
];

// 개인택시양수 시트 (24열: A~X)
var TAXI_HEADERS = [
  '순번', '제출일시', '수료날짜', '연령', '성별',
  '사업용경험', '사업용경력', '자가용경력', '양수계획',
  '개인평균'
].concat(SHORT_Q_HEADERS).concat([
  '가장만족항목', '교육 개선의견', '시설 개선의견', '기타 의견'
]);

// 버스양성과정 / 일반과정 시트 (23열: A~W)
var STANDARD_HEADERS = [
  '순번', '제출일시', '수료날짜', '연령', '성별',
  '사업용경험', '사업용경력', '자가용경력',
  '개인평균'
].concat(SHORT_Q_HEADERS).concat([
  '가장만족항목', '교육 개선의견', '시설 개선의견', '기타 의견'
]);

/**
 * 스프레드시트를 열 때 상단에 전용 관리 메뉴 추가
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📊 화성센터 설문 관리')
    .addItem('요약대시보드 새로고침', 'refreshDashboard')
    .addItem('올해 주요 과정 시트 미리 생성', 'setupSheets')
    .addToUi();
}

/**
 * 최초 1회 실행: 올해 주요 시트(개인택시양수, 버스양성과정)와 요약대시보드를 생성합니다.
 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var yy = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yy');
  ensureCourseSheet_(ss, yy + '년 개인택시양수', true);
  ensureCourseSheet_(ss, yy + '년 버스양성과정', false);
  refreshDashboard();

  // 기본 빈 '시트1' / 'Sheet1'이 비어 있으면 자동 정리
  ['시트1', 'Sheet1'].forEach(function (defName) {
    var defSheet = ss.getSheetByName(defName);
    if (defSheet && defSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(defSheet);
    }
  });
}

/**
 * (선택) Apps Script 편집기에서 직접 시트 저장 및 서식을 테스트할 때 실행하는 함수
 */
function testWriteSample() {
  setupSheets();
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  saveSurveyResponse_({
    submissionId: 'TEST-TAXI-' + Date.now(),
    surveyType: 'taxi',
    courseName: '개인택시양수',
    eduDate: today,
    age: '54',
    gender: '1',
    bizExp: '1',
    bizMonths: '42',
    privMonths: '180',
    transfer: '2',
    r1: '10', r2: '9', r3: '10', r4: '9', r5: '10',
    r6: '10', r7: '9', r8: '10', r9: '10', r10: '10',
    satisfiedText: '체험교육',
    imp_edu_yn: '1', imp_edu_text: '',
    imp_facility_yn: '2', imp_facility_text: '[샘플] 휴게실 의자가 조금 더 있으면 좋겠습니다.',
    imp_etc_yn: '1', imp_etc_text: ''
  });
  saveSurveyResponse_({
    submissionId: 'TEST-BUS-' + Date.now(),
    surveyType: 'bus',
    courseName: '버스양성과정',
    eduDate: today,
    age: '44',
    gender: '1',
    bizExp: '2',
    bizMonths: '18',
    privMonths: '132',
    r1: '10', r2: '10', r3: '10', r4: '9', r5: '10',
    r6: '9', r7: '10', r8: '10', r9: '10', r10: '10',
    satisfiedText: '교수진',
    imp_edu_yn: '1', imp_edu_text: '',
    imp_facility_yn: '1', imp_facility_text: '',
    imp_etc_yn: '2', imp_etc_text: '[샘플] 버스양성과정 연동 테스트입니다.'
  });
  saveSurveyResponse_({
    submissionId: 'TEST-EV-' + Date.now(),
    surveyType: 'general',
    courseName: '일반기본교육(전기차)',
    eduDate: today,
    age: '38',
    gender: '2',
    bizExp: '6',
    bizMonths: '',
    privMonths: '96',
    r1: '9', r2: '9', r3: '10', r4: '10', r5: '10',
    r6: '9', r7: '8', r8: '10', r9: '10', r10: '9',
    satisfiedText: '체험교육',
    imp_edu_yn: '1', imp_edu_text: '',
    imp_facility_yn: '1', imp_facility_text: '',
    imp_etc_yn: '1', imp_etc_text: ''
  });
}

/**
 * POST 요청 처리 (메인 제출 방식)
 */
function doPost(e) {
  try {
    var data = {};
    if (e && e.postData && e.postData.contents) {
      data = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    if (data.action === 'clearShoutout') {
      return jsonResponse_(clearShoutout_(data));
    }
    if (data.action === 'deleteSheet') {
      return jsonResponse_(deleteSurveySheet_(data));
    }

    var result = saveSurveyResponse_(data);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * GET 요청 처리 (연동 진단 ping + 폴백 제출 + 브라우저 상태 확인)
 */
function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};

  if (params.action === 'live') {
    return jsonResponse_(getLiveBoardData_(params), params.callback);
  }

  if (params.action === 'ping') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var allSheets = ss.getSheets();
    var list = [];
    var hasDash = false;
    allSheets.forEach(function (sh) {
      var name = sh.getName();
      if (name === SHEET_DASHBOARD) {
        hasDash = true;
      } else {
        var count = Math.max(0, sh.getLastRow() - 3);
        list.push({ name: name, count: count });
      }
    });
    return jsonResponse_({
      ok: true,
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      serverTime: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
      dashboard: hasDash,
      sheets: list
    }, params.callback);
  }

  if (!params.eduDate && params.r1 === undefined) {
    return ContentService
      .createTextOutput('화성교통안전체험교육센터 고객만족도 조사 서버가 정상 작동 중입니다.')
      .setMimeType(ContentService.MimeType.TEXT);
  }

  try {
    var result = saveSurveyResponse_(params);
    return jsonResponse_(result, params.callback);
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) }, params.callback);
  }
}

function jsonResponse_(obj, callback) {
  var json = JSON.stringify(obj);
  if (callback && /^[a-zA-Z0-9_$.]+$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * 연도(YY년) + 교육과정명으로 시트 탭 이름을 결정합니다.
 */
function resolveSheetName_(data) {
  var yy = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yy');
  if (data.eduDate && /^\d{4}-\d{2}-\d{2}$/.test(String(data.eduDate))) {
    yy = String(data.eduDate).substring(2, 4);
  }

  var courseLabel;
  if (data.surveyType === 'taxi') {
    courseLabel = '개인택시양수';
  } else if (data.surveyType === 'bus') {
    courseLabel = '버스양성과정';
  } else {
    courseLabel = String(data.courseName || '일반과정').trim();
  }

  // 시트 이름 금지 문자 제거 및 길이 제한
  courseLabel = courseLabel.replace(/[\\\/\?\*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
  if (courseLabel.length > 75) courseLabel = courseLabel.substring(0, 75);

  return yy + '년 ' + courseLabel;
}

/**
 * 기수 / 번호 입력값에서 숫자만 추출하고 앞자리 0을 제거해 정수로 정규화합니다.
 * 예: "200기" -> "200", "0200" -> "200", "001" -> "1"
 */
function normalizePositiveIntStr_(raw) {
  var digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  var num = parseInt(digits, 10);
  if (isNaN(num) || num <= 0) return '';
  return String(num);
}

/**
 * 개월수를 읽기 좋은 "N년 M개월" 형식으로 변환합니다.
 */
function formatMonths_(raw) {
  if (raw === '' || raw === null || raw === undefined) return '-';
  var m = Number(raw);
  if (isNaN(m)) return '-';
  if (m === 0) return '0년';
  var y = Math.floor(m / 12);
  var rem = m % 12;
  if (y > 0 && rem > 0) return y + '년 ' + rem + '개월';
  if (y > 0) return y + '년';
  return rem + '개월';
}

/**
 * 개선의견: 없음이면 '-', 있음이면 작성 내용을 반환합니다.
 */
function formatFeedback_(yn, text) {
  if (String(yn) === '2' && text && String(text).trim() !== '') {
    return String(text).trim();
  }
  return '-';
}

/**
 * 응답 저장 (LockService 동시성 제어 + submissionId 중복 차단 + 고가독성 행 서식 적용)
 */
function saveSurveyResponse_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var cache = CacheService.getScriptCache();
    var subId = data.submissionId ? String(data.submissionId) : '';
    if (subId) {
      var cached = cache.get('sub_' + subId);
      if (cached) {
        var prev = JSON.parse(cached);
        prev.duplicate = true;
        return prev;
      }
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = resolveSheetName_(data);
    var isNewSheet = !ss.getSheetByName(sheetName);

    // 관리자 도구(PDF/설문빌더)로 추가한 맞춤형 설문 저장
    if (data.surveyType === 'custom' && Array.isArray(data.answers)) {
      var customRes = saveCustomSurveyResponse_(ss, sheetName, data);
      if (isNewSheet) refreshDashboard();
      invalidateLiveCache_(sheetName);
      if (subId) cache.put('sub_' + subId, JSON.stringify(customRes), 600);
      return customRes;
    }

    var isTaxi = (data.surveyType === 'taxi') || (!data.courseName && !!data.transfer);
    var sheet = ensureCourseSheet_(ss, sheetName, isTaxi);

    var nextRow = Math.max(4, sheet.getLastRow() + 1);
    var seq = nextRow - 3;
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');

    var scores = [];
    var sum = 0;
    var count = 0;
    for (var i = 1; i <= 10; i++) {
      var raw = data['r' + i];
      var num = (raw !== undefined && raw !== '') ? Number(raw) : '';
      scores.push(num);
      if (typeof num === 'number' && !isNaN(num)) {
        sum += num;
        count++;
      }
    }
    var avg = count > 0 ? Math.round((sum / count) * 100) / 100 : '';

    var genderTxt = GENDER_MAP[String(data.gender || '')] || '';
    var bizCodes = String(data.bizExp || '').split(',').map(function(s) { return s.trim(); }).filter(function(s) { return !!s; });
    var bizTxtList = [];
    var hasBizExp = false;
    for (var bIdx = 0; bIdx < bizCodes.length; bIdx++) {
      var bc = bizCodes[bIdx];
      if (BIZ_EXP_MAP[bc]) bizTxtList.push(BIZ_EXP_MAP[bc]);
      if (bc !== '6' && BIZ_EXP_MAP[bc]) hasBizExp = true;
    }
    var bizTxt = bizTxtList.join(', ');
    var bizCareerTxt = hasBizExp ? formatMonths_(data.bizMonths) : '-';
    var privCareerTxt = formatMonths_(data.privMonths);
    var transferTxt = TRANSFER_MAP[String(data.transfer || '')] || '';

    var eduFb = formatFeedback_(data.imp_edu_yn, data.imp_edu_text);
    var facFb = formatFeedback_(data.imp_facility_yn, data.imp_facility_text);
    var etcFb = formatFeedback_(data.imp_etc_yn, data.imp_etc_text);

    var row;
    if (isTaxi) {
      row = [
        seq, now, data.eduDate || '', data.age ? Number(data.age) : '', genderTxt,
        bizTxt, bizCareerTxt, privCareerTxt, transferTxt, avg
      ].concat(scores).concat([
        data.satisfiedText || '', eduFb, facFb, etcFb
      ]);
    } else {
      row = [
        seq, now, data.eduDate || '', data.age ? Number(data.age) : '', genderTxt,
        bizTxt, bizCareerTxt, privCareerTxt, avg
      ].concat(scores).concat([
        data.satisfiedText || '', eduFb, facFb, etcFb
      ]);
    }

    var range = sheet.getRange(nextRow, 1, 1, row.length);
    range.setValues([row]);
    styleDataRow_(sheet, nextRow, row, isTaxi);
    appendExtraFieldsToRow_(sheet, nextRow, data);

    // 새 연도/과정 시트가 처음 생겼으면 대시보드에 자동 추가
    if (isNewSheet) {
      refreshDashboard();
    }
    invalidateLiveCache_(sheetName);

    var response = { ok: true, sheet: sheetName, row: nextRow, seq: seq, duplicate: false };
    if (subId) {
      cache.put('sub_' + subId, JSON.stringify(response), 600);
    }
    return response;
  } finally {
    lock.releaseLock();
  }
}

/**
 * 연도·과정 시트가 없으면 리포트형 서식(제목 배너 + 요약 평균 바 + 색상 헤더 + 열너비)으로 생성
 */
function ensureCourseSheet_(ss, name, isTaxi) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }

  if (sheet.getLastRow() >= 3) {
    return sheet;
  }

  var headers = isTaxi ? TAXI_HEADERS : STANDARD_HEADERS;
  var totalCols = headers.length;
  var avgColIdx = isTaxi ? 10 : 9;       // J(택시) or I(일반/버스)
  var scoreStartIdx = avgColIdx + 1;     // K(택시) or J(일반/버스)
  var opinionStartIdx = scoreStartIdx + 10;

  sheet.clear();

  // 1행: 시트 타이틀 배너
  sheet.getRange(1, 1, 1, totalCols).merge()
    .setValue('📊 ' + name + ' 고객만족도 조사 현황')
    .setBackground('#0f4c5c')
    .setFontColor('#ffffff')
    .setFontSize(13)
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);

  // 2행: 실시간 요약 바 (총 응답 인원 + 전체 평균 + 문항별 평균)
  var avgColLetter = colToLetter_(avgColIdx);
  sheet.getRange(2, 1, 1, avgColIdx - 1).merge()
    .setFormula('="총 응답자: " & COUNTA(B4:B) & "명  |  100점 환산: " & TEXT(IFERROR(AVERAGE(' + avgColLetter + '4:' + avgColLetter + ')*10, 0), "0.0") & "점"')
    .setBackground('#e6f2f4')
    .setFontColor('#0a3440')
    .setFontWeight('bold')
    .setFontSize(10.5)
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle');

  sheet.getRange(2, avgColIdx)
    .setFormula('=IFERROR(AVERAGE(' + avgColLetter + '4:' + avgColLetter + '), 0)')
    .setNumberFormat('0.00')
    .setBackground('#cfe6ea')
    .setFontColor('#0a3440')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  for (var s = 0; s < 10; s++) {
    var colL = colToLetter_(scoreStartIdx + s);
    sheet.getRange(2, scoreStartIdx + s)
      .setFormula('=IFERROR(AVERAGE(' + colL + '4:' + colL + '), 0)')
      .setNumberFormat('0.0')
      .setBackground('#e6f2f4')
      .setFontColor('#0f4c5c')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
  }

  var fb1L = colToLetter_(opinionStartIdx + 1);
  var fb3L = colToLetter_(opinionStartIdx + 3);
  sheet.getRange(2, opinionStartIdx, 1, 4).merge()
    .setFormula('="개선·건의 작성: " & (COUNTIF(' + fb1L + '4:' + fb3L + ', "<>-") - COUNTBLANK(' + fb1L + '4:' + fb3L + ')) & "건"')
    .setBackground('#fff3eb')
    .setFontColor('#9a3412')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(2, 30);

  // 3행: 영역별 색상 구분 컬럼 헤더
  var headerRange = sheet.getRange(3, 1, 1, totalCols);
  headerRange.setValues([headers])
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  sheet.getRange(3, 1, 1, avgColIdx - 1).setBackground('#1b4958');
  sheet.getRange(3, avgColIdx, 1, 11).setBackground('#1a6b7c');
  sheet.getRange(3, opinionStartIdx, 1, 4).setBackground('#9a4a16');
  sheet.setRowHeight(3, 38);

  // 상단 3행 고정 + 자동 필터
  sheet.setFrozenRows(3);
  sheet.getRange(3, 1, 1, totalCols).createFilter();

  // 가독성 최적화 열 너비 지정
  var widths = isTaxi
    ? [50, 132, 98, 54, 54, 108, 90, 90, 128, 72, 62, 62, 62, 62, 62, 62, 62, 62, 62, 62, 110, 220, 220, 220]
    : [50, 132, 98, 54, 54, 108, 90, 90, 72, 62, 62, 62, 62, 62, 62, 62, 62, 62, 62, 110, 220, 220, 220];

  for (var c = 0; c < widths.length; c++) {
    sheet.setColumnWidth(c + 1, widths[c]);
  }

  return sheet;
}

/**
 * 새로 추가된 데이터 행에 줄무늬, 테두리, 저점수/개선의견 강조 서식을 자동 적용합니다.
 */
function styleDataRow_(sheet, rowNum, rowValues, isTaxi) {
  var totalCols = rowValues.length;
  var avgColIdx = isTaxi ? 10 : 9;
  var scoreStartIdx = avgColIdx + 1;
  var opinionStartIdx = scoreStartIdx + 10;
  var baseBg = (rowNum % 2 === 0) ? '#ffffff' : '#f7fafb';

  var rowRange = sheet.getRange(rowNum, 1, 1, totalCols);
  rowRange
    .setBackground(baseBg)
    .setFontColor('#182226')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#dce4e6', SpreadsheetApp.BorderStyle.SOLID);

  // 기본정보 & 점수: 가운데 정렬
  sheet.getRange(rowNum, 1, 1, opinionStartIdx).setHorizontalAlignment('center');

  // 의견 3열: 왼쪽 정렬 + 자동 줄바꿈
  var fbRange = sheet.getRange(rowNum, opinionStartIdx + 1, 1, 3);
  fbRange.setHorizontalAlignment('left').setWrap(true);

  // 개인평균 강조 (7점 미만이면 연빨강 경고, 이상이면 연청록 강조)
  var avgVal = Number(rowValues[avgColIdx - 1]);
  var avgCell = sheet.getRange(rowNum, avgColIdx);
  avgCell.setNumberFormat('0.00').setFontWeight('bold');
  if (!isNaN(avgVal) && avgVal < 7) {
    avgCell.setBackground('#fee2e2').setFontColor('#b91c1c');
  } else {
    avgCell.setBackground('#e6f2f4').setFontColor('#0a3440');
  }

  // 개별 문항 5점 이하 강조
  for (var s = 0; s < 10; s++) {
    var sc = Number(rowValues[scoreStartIdx - 1 + s]);
    if (!isNaN(sc) && sc <= 5) {
      sheet.getRange(rowNum, scoreStartIdx + s)
        .setBackground('#fee2e2')
        .setFontColor('#b91c1c')
        .setFontWeight('bold');
    }
  }

  // 개선의견 작성된 셀만 연주황 강조 ('-'는 연회색)
  var hasLongText = false;
  for (var f = 0; f < 3; f++) {
    var txt = String(rowValues[opinionStartIdx + f] || '-');
    var cell = sheet.getRange(rowNum, opinionStartIdx + 1 + f);
    if (txt !== '-') {
      cell.setBackground('#fff7ed').setFontColor('#9a3412');
      if (txt.length > 22) hasLongText = true;
    } else {
      cell.setHorizontalAlignment('center').setFontColor('#94a3b8');
    }
  }

  sheet.setRowHeight(rowNum, hasLongText ? 44 : 28);
}

/**
 * 긴 설문 문항 텍스트를 구글 시트 열 헤더에 보기 좋게 12~16자 내외로 자동 요약합니다.
 */
function summarizeHeader_(rawLabel, shortLabel, index) {
  var custom = String(shortLabel || '').trim();
  if (custom) {
    return (index + 1) + '. ' + custom;
  }
  var s = String(rawLabel || ('문항' + (index + 1))).trim();
  // 앞쪽 중복 번호 제거 (예: "1-1. ", "1. ", "Q1. ")
  s = s.replace(/^(?:Q\s*\d+|문\s*\d+|\d+(?:-\d+)?)\s*[\.\)]\s*/i, '');
  // 불필요한 서술 어미/안내 표현 축약
  s = s
    .replace(/\(중복\s*선택\s*가능\)|\(중복\)|\(복수\s*선택\)/g, '(중복)')
    .replace(/(이라고|라고)\s*생각하는\s*(것을|점을)\s*/g, ' ')
    .replace(/에\s*(대해|관해)\s*(어떻게|얼마나)\s*/g, ' ')
    .replace(/상황이\s*발생했을\s*때\s*/g, ' 시 ')
    .replace(/(선택해\s*주세요|선택해주세요|입력해\s*주세요|입력해주세요|작성해\s*주세요|작성해주세요|표시해\s*주십시오|표시해주십시오|알고\s*계십니까|생각하십니까|만족하십니까|있으십니까|하십니까|인가요|입니까)[\.\?\!\s]*$/g, '')
    .replace(/[\?\!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length > 16) {
    s = s.substring(0, 15).trim() + '…';
  }
  return (index + 1) + '. ' + (s || ('문항' + (index + 1)));
}

/**
 * 관리자 도구로 추가한 맞춤형 설문 시트 자동 생성 및 응답 저장
 * - 문항별로 요약된 헤더 생성 + 셀 메모(Note)에 전체 원문 보관
 * - 기존에 잘못된 10문항 양식으로 생성된 빈 시트가 있으면 자동 초기화 후 재구성
 */
function saveCustomSurveyResponse_(ss, sheetName, data) {
  var rawAnswers = Array.isArray(data.answers) ? data.answers : [];
  // 안내 문구(section) 전용 항목은 시트 열에서 제외
  var answers = rawAnswers.filter(function (a) {
    return a && a.type !== 'section';
  });

  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  // 기존 시트가 구버전 10문항 양식('연령' / '개인평균' 헤더)으로 잘못 생성되어 있으면 자동 재구성
  var needsBuild = sheet.getLastRow() < 3;
  if (!needsBuild) {
    var col4Header = String(sheet.getRange(3, 4).getValue() || '');
    var col9Header = String(sheet.getRange(3, 9).getValue() || '');
    if (col4Header === '연령' && (col9Header === '개인평균' || col9Header === '양수계획')) {
      needsBuild = true;
    }
  }

  var baseHeaders = ['순번', '제출일시', '수료날짜'];
  var qNum = 0;
  var qHeaders = answers.map(function (a) {
    if (a.isMeta) {
      return String(a.shortLabel || a.label || '').trim();
    }
    return summarizeHeader_(a.label, a.shortLabel, qNum++);
  });
  var allHeaders = baseHeaders.concat(qHeaders);

  var metaWidthMap = {
    '교육과정': 155,
    '교육번호': 72,
    '연령': 64,
    '성별': 64,
    '사업용경험': 115,
    '사업용경력': 88,
    '자가용경력': 88
  };

  var curHdrs;
  if (needsBuild) {
    if (sheet.getFilter()) {
      sheet.getFilter().remove();
    }
    sheet.clear();
    var totalCols = Math.max(4, allHeaders.length);

    // 1행: 시트 타이틀 배너
    sheet.getRange(1, 1, 1, totalCols).merge()
      .setValue('📋 ' + sheetName + ' 응답 현황')
      .setBackground('#0f4c5c')
      .setFontColor('#ffffff')
      .setFontSize(13)
      .setFontWeight('bold')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 36);

    // 2행: 총 응답자 수 + 점수형(slider10/scale5) 문항 실시간 평균 바
    sheet.getRange(2, 1, 1, 3).merge()
      .setFormula('="총 응답자: " & COUNTA(B4:B) & "명"')
      .setBackground('#e6f2f4')
      .setFontColor('#0a3440')
      .setFontWeight('bold')
      .setHorizontalAlignment('left')
      .setVerticalAlignment('middle');

    for (var s = 0; s < answers.length; s++) {
      var colIdx = 4 + s;
      var cell2 = sheet.getRange(2, colIdx);
      if (answers[s].type === 'slider10' || answers[s].type === 'scale5') {
        var colL = colToLetter_(colIdx);
        cell2
          .setFormula('=IFERROR(AVERAGE(' + colL + '4:' + colL + '), 0)')
          .setNumberFormat('0.0"점"')
          .setBackground('#cfe6ea')
          .setFontColor('#0a3440')
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
      } else {
        cell2.setBackground('#e6f2f4').setValue('');
      }
    }
    sheet.setRowHeight(2, 28);

    // 3행: 요약 헤더 + 전체 원문 셀 메모(마우스 오버 시 확인 가능)
    var headerRange = sheet.getRange(3, 1, 1, allHeaders.length);
    headerRange
      .setValues([allHeaders])
      .setBackground('#1b4958')
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setFontSize(10)
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setWrap(true);

    for (var n = 0; n < answers.length; n++) {
      var hdrCell3 = sheet.getRange(3, 4 + n);
      if (!answers[n].isMeta) {
        hdrCell3.setBackground('#1a6b7c');
        var fullText = String(answers[n].label || '').trim();
        if (fullText) {
          hdrCell3.setNote('전체 문항:\n' + fullText);
        }
      }
    }

    sheet.setRowHeight(3, 40);
    sheet.setFrozenRows(3);
    sheet.getRange(3, 1, 1, allHeaders.length).createFilter();

    sheet.setColumnWidth(1, 52);
    sheet.setColumnWidth(2, 132);
    sheet.setColumnWidth(3, 100);
    for (var c = 0; c < answers.length; c++) {
      var tp = answers[c].type;
      var hKey = qHeaders[c];
      var w = answers[c].isMeta
        ? (metaWidthMap[hKey] || 110)
        : (tp === 'textarea' ? 230 : (tp === 'slider10' || tp === 'scale5' ? 88 : (tp === 'checkbox' ? 175 : 135)));
      sheet.setColumnWidth(4 + c, w);
    }
    curHdrs = allHeaders.slice();
  } else {
    // 설문에 새 문항이 나중에 추가된 경우 기존 헤더에 없는 문항만 오른쪽 끝에 추가 (기수/한마디 열 보존)
    var curLastCol = Math.max(1, sheet.getLastColumn());
    curHdrs = sheet.getRange(3, 1, 1, curLastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var insertCol = curLastCol + 1;
    for (var addIdx = 0; addIdx < allHeaders.length; addIdx++) {
      var targetHdr = allHeaders[addIdx];
      if (targetHdr === '수료날짜' && (curHdrs.indexOf('교육일자') !== -1 || curHdrs.indexOf('입교일자') !== -1)) {
        continue;
      }
      if (curHdrs.indexOf(targetHdr) === -1) {
        var hdrCell = sheet.getRange(3, insertCol);
        var ansObj = answers[addIdx - 3];
        hdrCell
          .setValue(targetHdr)
          .setBackground((ansObj && ansObj.isMeta) ? '#1b4958' : '#1a6b7c')
          .setFontColor('#ffffff')
          .setFontWeight('bold')
          .setFontSize(10)
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle')
          .setWrap(true);
        if (ansObj && !ansObj.isMeta && ansObj.label) {
          hdrCell.setNote('전체 문항:\n' + ansObj.label);
        }
        sheet.setColumnWidth(insertCol, (ansObj && ansObj.isMeta && metaWidthMap[targetHdr]) ? metaWidthMap[targetHdr] : 145);
        curHdrs.push(targetHdr);
        insertCol++;
      }
    }
  }

  var nextRow = Math.max(4, sheet.getLastRow() + 1);
  var seq = nextRow - 3;
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var eduDateVal = (data.hasEduDate === false && !data.eduDate) ? '-' : (data.eduDate || '-');
  var vals = answers.map(function (a) {
    if ((a.type === 'slider10' || a.type === 'scale5' || a.type === 'number') && a.value !== '') {
      var n = Number(a.value);
      return isNaN(n) ? a.value : n;
    }
    return a.value && String(a.value).trim() !== '' ? String(a.value).trim() : '-';
  });

  // 기존 열 위치(curHdrs)에 맞춰 안전하게 매핑 (추가 문항이 뒤에 붙어도 기수/한마디 열을 덮어쓰지 않음)
  var rowMap = {
    '순번': seq,
    '제출일시': now,
    '수료날짜': eduDateVal,
    '교육일자': eduDateVal,
    '입교일자': eduDateVal
  };
  for (var m = 0; m < qHeaders.length; m++) {
    rowMap[qHeaders[m]] = vals[m];
  }
  var row = curHdrs.map(function (h) {
    return Object.prototype.hasOwnProperty.call(rowMap, h) ? rowMap[h] : '-';
  });
  var baseBg = (nextRow % 2 === 0) ? '#ffffff' : '#f7fafb';

  var range = sheet.getRange(nextRow, 1, 1, row.length);
  range.setValues([row])
    .setBackground(baseBg)
    .setFontColor('#182226')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center')
    .setWrap(true)
    .setBorder(true, true, true, true, true, true, '#dce4e6', SpreadsheetApp.BorderStyle.SOLID);

  var hasLong = false;
  for (var v = 0; v < answers.length; v++) {
    var colPos = curHdrs.indexOf(qHeaders[v]) + 1;
    if (colPos <= 0) continue;
    var cell = sheet.getRange(nextRow, colPos);
    var vTxt = String(vals[v] || '-');
    if (answers[v].type === 'textarea' && vTxt !== '-') {
      cell.setHorizontalAlignment('left').setBackground('#fff7ed').setFontColor('#9a3412');
      if (vTxt.length > 22) hasLong = true;
    } else if (vTxt === '-') {
      cell.setFontColor('#94a3b8');
    } else if (answers[v].type === 'checkbox') {
      cell.setHorizontalAlignment('left');
      if (vTxt.length > 18) hasLong = true;
    }
  }
  sheet.setRowHeight(nextRow, hasLong ? 44 : 28);
  appendExtraFieldsToRow_(sheet, nextRow, data);

  return { ok: true, sheet: sheetName, row: nextRow, seq: seq, duplicate: false };
}

/**
 * 기존 열 구조를 깨뜨리지 않고 시트 오른쪽 끝에 '기수', '닉네임', '수료 한마디' 및
 * 기본 설문에 추가된 커스텀 문항(extraAnswers)을 안전하게 기록합니다.
 */
function appendExtraFieldsToRow_(sheet, rowNum, data) {
  var cohort = normalizePositiveIntStr_(data.cohort);
  var author = String(data.shoutoutAuthor || '').trim().substring(0, 20);
  var shoutout = String(data.shoutout || '').trim();
  var extraAnswers = Array.isArray(data.extraAnswers) ? data.extraAnswers : [];

  var includeCohort = (data.hasCohortField !== false) || (cohort !== '');
  var includeShoutout = (data.includeShoutout !== false) || (shoutout !== '');

  var fields = [];
  if (includeCohort) {
    fields.push({ header: '기수', value: cohort || '-', width: 92, bg: '#1e4d8c', align: 'center' });
  }
  if (includeShoutout) {
    fields.push({ header: '닉네임', value: author || (shoutout ? '익명' : '-'), width: 92, bg: '#1e4d8c', align: 'center' });
    fields.push({ header: '수료 한마디', value: shoutout || '-', width: 250, bg: '#16794c', align: 'left', isShoutout: true });
  }

  extraAnswers.forEach(function (ea, idx) {
    if (!ea || ea.type === 'section' || ea.type === 'pagebreak') return;
    fields.push({
      header: '추가: ' + summarizeHeader_(ea.label, ea.shortLabel, idx).replace(/^\d+\.\s*/, ''),
      note: ea.label ? ('전체 문항:\n' + ea.label) : '',
      value: (ea.value !== undefined && String(ea.value).trim() !== '') ? String(ea.value).trim() : '-',
      width: ea.type === 'textarea' ? 220 : 140,
      bg: '#4b5563',
      align: ea.type === 'textarea' ? 'left' : 'center'
    });
  });

  var lastCol = Math.max(1, sheet.getLastColumn());
  var headerRow = sheet.getRange(3, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  var baseBg = (rowNum % 2 === 0) ? '#ffffff' : '#f7fafb';

  fields.forEach(function (f) {
    var colIdx = headerRow.indexOf(f.header) + 1;
    if (colIdx === 0) {
      colIdx = headerRow.length + 1;
      headerRow.push(f.header);
      var hCell = sheet.getRange(3, colIdx);
      hCell
        .setValue(f.header)
        .setBackground(f.bg)
        .setFontColor('#ffffff')
        .setFontWeight('bold')
        .setFontSize(10)
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle')
        .setWrap(true);
      if (f.note) hCell.setNote(f.note);
      sheet.setColumnWidth(colIdx, f.width);
    }

    var cell = sheet.getRange(rowNum, colIdx);
    cell
      .setValue(f.value)
      .setBackground(baseBg)
      .setFontColor('#182226')
      .setFontSize(10)
      .setVerticalAlignment('middle')
      .setHorizontalAlignment(f.align)
      .setWrap(true)
      .setBorder(true, true, true, true, true, true, '#dce4e6', SpreadsheetApp.BorderStyle.SOLID);

    if (f.value === '-') {
      cell.setHorizontalAlignment('center').setFontColor('#94a3b8');
    } else if (f.isShoutout) {
      cell.setBackground('#ecfdf3').setFontColor('#14532d').setFontWeight('bold');
      if (f.value.length > 22) {
        sheet.setRowHeight(rowNum, Math.max(44, sheet.getRowHeight(rowNum)));
      }
    }
  });
}

var LIVE_CACHE_TTL_SEC = 60;
var LIVE_SHEETS_CACHE_KEY = 'hs_live_sheets_v3';

function makeLiveCacheKey_(sheetName) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(sheetName || ''));
  return 'hs_live_v3_' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '');
}

function invalidateLiveCache_(sheetName) {
  try {
    var cache = CacheService.getScriptCache();
    cache.remove(LIVE_SHEETS_CACHE_KEY);
    if (sheetName) {
      cache.remove(makeLiveCacheKey_(sheetName));
    }
  } catch (e) {}
}

function formatCellDateStr_(val, withTime) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Seoul', withTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  return String(val).trim();
}

/**
 * 실시간 응답 인원 집계 + 기수별 수료 한마디 스크린 공유용 API (?action=live)
 * - CacheService 60초 캐싱 + 단일 getValues() 일괄 읽기로 조회 속도 최적화
 */
function getLiveBoardData_(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cache = CacheService.getScriptCache();
  var nowStr = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');

  // Step A: 시트 목록 및 인원 요약 (캐시 우선)
  var sheetSummaries = null;
  var sheetsCached = false;
  try {
    var cachedSheetsJson = cache.get(LIVE_SHEETS_CACHE_KEY);
    if (cachedSheetsJson) {
      sheetSummaries = JSON.parse(cachedSheetsJson);
      sheetsCached = true;
    }
  } catch (e) {
    sheetSummaries = null;
  }

  if (!Array.isArray(sheetSummaries)) {
    var rawSheets = ss.getSheets();
    sheetSummaries = [];
    for (var si = 0; si < rawSheets.length; si++) {
      var sh = rawSheets[si];
      var sName = sh.getName();
      if (sName === SHEET_DASHBOARD) continue;
      var sLastRow = sh.getLastRow();
      if (sLastRow >= 3) {
        sheetSummaries.push({ name: sName, count: Math.max(0, sLastRow - 3) });
      }
    }
    sheetSummaries.sort(function (a, b) {
      return b.name.localeCompare(a.name, 'ko');
    });
    try {
      cache.put(LIVE_SHEETS_CACHE_KEY, JSON.stringify(sheetSummaries), LIVE_CACHE_TTL_SEC);
    } catch (e) {}
  }

  // Step B: 대상 시트 결정
  var requestedSheet = params.sheet ? String(params.sheet) : '';
  var selectedName = '';
  if (requestedSheet) {
    for (var qi = 0; qi < sheetSummaries.length; qi++) {
      if (sheetSummaries[qi].name === requestedSheet) {
        selectedName = requestedSheet;
        break;
      }
    }
  }
  if (!selectedName && sheetSummaries.length > 0) {
    for (var fi = 0; fi < sheetSummaries.length; fi++) {
      if (sheetSummaries[fi].count > 0) {
        selectedName = sheetSummaries[fi].name;
        break;
      }
    }
    if (!selectedName) selectedName = sheetSummaries[0].name;
  }

  if (!selectedName) {
    return {
      ok: true,
      cached: sheetsCached,
      serverTime: nowStr,
      sheets: sheetSummaries,
      selectedSheet: '',
      cohorts: [],
      selectedCohort: 'ALL',
      totalCount: 0,
      avgScore: null,
      latestSubmitTime: '',
      shoutouts: [],
      allShoutouts: [],
      sheetTotalCount: 0,
      sheetAvgScore: null,
      sheetLatestSubmitTime: ''
    };
  }

  // Step C: 선택 시트 파싱 요약 (캐시 우선, 미스 시 getValues 1회 일괄 읽기)
  var sheetPayload = null;
  var wasCached = false;
  var sheetCacheKey = makeLiveCacheKey_(selectedName);
  try {
    var cachedSheetJson = cache.get(sheetCacheKey);
    if (cachedSheetJson) {
      sheetPayload = JSON.parse(cachedSheetJson);
      wasCached = true;
    }
  } catch (e) {
    sheetPayload = null;
  }

  if (!sheetPayload) {
    var targetSheet = ss.getSheetByName(selectedName);
    if (!targetSheet) {
      invalidateLiveCache_(selectedName);
      return {
        ok: true,
        cached: false,
        serverTime: nowStr,
        sheets: sheetSummaries,
        selectedSheet: '',
        cohorts: [],
        selectedCohort: 'ALL',
        totalCount: 0,
        avgScore: null,
        latestSubmitTime: '',
        shoutouts: [],
        allShoutouts: [],
        sheetTotalCount: 0,
        sheetAvgScore: null,
        sheetLatestSubmitTime: ''
      };
    }

    var lastRow = targetSheet.getLastRow();
    var lastCol = Math.max(1, targetSheet.getLastColumn());
    var table = lastRow >= 3 ? targetSheet.getRange(3, 1, lastRow - 2, lastCol).getValues() : [];
    var headers = table.length > 0 ? table[0].map(function (h) { return String(h || '').trim(); }) : [];

    var idxTime = headers.indexOf('제출일시');
    var idxDate = headers.indexOf('수료날짜');
    if (idxDate === -1) idxDate = headers.indexOf('입교일자');
    if (idxDate === -1) idxDate = headers.indexOf('교육일자');
    var idxAvg = headers.indexOf('개인평균');
    var idxCohort = headers.indexOf('기수');
    var idxAuthor = headers.indexOf('닉네임');
    if (idxAuthor === -1) idxAuthor = headers.indexOf('번호');
    var idxShoutout = headers.indexOf('수료 한마디');

    var cohortMap = {};
    var allShoutouts = [];
    var sheetTotalCount = 0;
    var sheetScoreSum = 0;
    var sheetScoreCnt = 0;
    var sheetLatestSubmitTime = '';

    for (var rIdx = 1; rIdx < table.length; rIdx++) {
      var r = table[rIdx];
      var timeStr = idxTime >= 0 ? formatCellDateStr_(r[idxTime], true) : '';
      if (!timeStr) continue;

      var rowNum = rIdx + 3;
      var dateStr = idxDate >= 0 ? formatCellDateStr_(r[idxDate], false) : '';
      var cohortRaw = idxCohort >= 0 ? String(r[idxCohort] || '').trim() : '';
      if (cohortRaw === '-') cohortRaw = '';
      var normCohort = normalizePositiveIntStr_(cohortRaw);
      var cohortDisplay = normCohort ? (normCohort + '기') : cohortRaw;

      var authorRaw = idxAuthor >= 0 ? String(r[idxAuthor] || '').trim() : '';
      if (authorRaw === '-') authorRaw = '';
      var authorDisplay = authorRaw || '익명';

      var shoutoutRaw = idxShoutout >= 0 ? String(r[idxShoutout] || '').trim() : '';
      if (shoutoutRaw === '-') shoutoutRaw = '';

      var avgRaw = idxAvg >= 0 ? r[idxAvg] : '';
      var avgNum = (avgRaw !== '' && avgRaw !== null && avgRaw !== undefined) ? Number(avgRaw) : NaN;
      var validAvg = !isNaN(avgNum) ? avgNum : null;

      var key = normCohort
        ? ('cohort:' + normCohort)
        : (cohortRaw ? ('cohort:' + cohortRaw) : ('date:' + (dateStr || '미지정')));
      var label = cohortDisplay
        ? (cohortDisplay + (dateStr ? ' (' + dateStr + ')' : ''))
        : ((dateStr || '날짜 미지정') + ' 수료');

      if (!cohortMap[key]) {
        cohortMap[key] = {
          key: key,
          label: label,
          cohort: cohortDisplay,
          eduDate: dateStr,
          latestTime: timeStr,
          count: 0,
          shoutoutCount: 0,
          scoreSum: 0,
          scoreCnt: 0
        };
      }
      cohortMap[key].count++;
      sheetTotalCount++;

      if (validAvg !== null) {
        cohortMap[key].scoreSum += validAvg;
        cohortMap[key].scoreCnt++;
        sheetScoreSum += validAvg;
        sheetScoreCnt++;
      }

      if (timeStr > cohortMap[key].latestTime) {
        cohortMap[key].latestTime = timeStr;
        if (dateStr && !cohortMap[key].eduDate) cohortMap[key].eduDate = dateStr;
      }
      if (timeStr > sheetLatestSubmitTime) {
        sheetLatestSubmitTime = timeStr;
      }

      if (shoutoutRaw) {
        cohortMap[key].shoutoutCount++;
        allShoutouts.push({
          rowNum: rowNum,
          seq: rIdx,
          cohortKey: key,
          time: timeStr,
          cohort: cohortDisplay || dateStr,
          author: authorDisplay,
          message: shoutoutRaw
        });
      }
    }

    allShoutouts.reverse();

    var cohorts = Object.keys(cohortMap).map(function (k) {
      var c = cohortMap[k];
      return {
        key: c.key,
        label: c.label,
        cohort: c.cohort,
        eduDate: c.eduDate,
        latestTime: c.latestTime,
        latestSubmitTime: c.latestTime,
        count: c.count,
        shoutoutCount: c.shoutoutCount,
        avgScore: c.scoreCnt > 0 ? Math.round((c.scoreSum / c.scoreCnt) * 100) / 100 : null
      };
    });
    cohorts.sort(function (a, b) {
      return String(b.latestTime).localeCompare(String(a.latestTime));
    });

    sheetPayload = {
      cohorts: cohorts,
      allShoutouts: allShoutouts,
      sheetTotalCount: sheetTotalCount,
      sheetAvgScore: sheetScoreCnt > 0 ? Math.round((sheetScoreSum / sheetScoreCnt) * 100) / 100 : null,
      sheetLatestSubmitTime: sheetLatestSubmitTime
    };

    try {
      var serialized = JSON.stringify(sheetPayload);
      if (serialized.length < 95000) {
        cache.put(sheetCacheKey, serialized, LIVE_CACHE_TTL_SEC);
      }
    } catch (e) {}
  }

  // Step D: 요청된 기수에 맞게 응답 슬라이스
  var cohortsOut = sheetPayload.cohorts || [];
  var allShoutoutsOut = sheetPayload.allShoutouts || [];
  var activeCohortObj = null;
  var reqCohort = params.cohortKey ? String(params.cohortKey) : '';

  if (reqCohort && reqCohort !== 'ALL') {
    for (var ci = 0; ci < cohortsOut.length; ci++) {
      if (cohortsOut[ci].key === reqCohort) {
        activeCohortObj = cohortsOut[ci];
        break;
      }
    }
  } else if (!reqCohort && cohortsOut.length > 0) {
    activeCohortObj = cohortsOut[0];
  }

  var selectedCohort = (reqCohort === 'ALL' || cohortsOut.length === 0)
    ? 'ALL'
    : (activeCohortObj ? activeCohortObj.key : cohortsOut[0].key);

  if (selectedCohort !== 'ALL' && !activeCohortObj && cohortsOut.length > 0) {
    activeCohortObj = cohortsOut[0];
  }

  var shoutouts = selectedCohort === 'ALL'
    ? allShoutoutsOut
    : allShoutoutsOut.filter(function (s) { return s.cohortKey === selectedCohort; });

  return {
    ok: true,
    cached: wasCached,
    serverTime: nowStr,
    sheets: sheetSummaries,
    selectedSheet: selectedName,
    cohorts: cohortsOut,
    selectedCohort: selectedCohort,
    totalCount: selectedCohort === 'ALL'
      ? (sheetPayload.sheetTotalCount || 0)
      : (activeCohortObj ? activeCohortObj.count : 0),
    avgScore: selectedCohort === 'ALL'
      ? sheetPayload.sheetAvgScore
      : (activeCohortObj ? activeCohortObj.avgScore : null),
    latestSubmitTime: selectedCohort === 'ALL'
      ? (sheetPayload.sheetLatestSubmitTime || '')
      : (activeCohortObj ? (activeCohortObj.latestSubmitTime || activeCohortObj.latestTime || '') : ''),
    shoutouts: shoutouts,
    allShoutouts: allShoutoutsOut,
    sheetTotalCount: sheetPayload.sheetTotalCount || 0,
    sheetAvgScore: sheetPayload.sheetAvgScore,
    sheetLatestSubmitTime: sheetPayload.sheetLatestSubmitTime || ''
  };
}

/**
 * 한마디 삭제 시 시트 인덱스가 밀렸을 가능성에 대비해 제출일시로 정확한 대상 행을 찾습니다.
 */
function findTargetRow_(sheet, rowNum, expectedTime) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 4) return -1;

  var lastCol = Math.max(1, sheet.getLastColumn());
  var headers = sheet.getRange(3, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var idxTime = headers.indexOf('제출일시');
  var rNum = parseInt(rowNum, 10);
  var expTime = String(expectedTime || '').trim();

  if (!isNaN(rNum) && rNum >= 4 && rNum <= lastRow) {
    if (!expTime || idxTime < 0) return rNum;
    var curTime = formatCellDateStr_(sheet.getRange(rNum, idxTime + 1).getValue(), true);
    if (curTime === expTime) return rNum;
  }

  if (expTime && idxTime >= 0) {
    var colVals = sheet.getRange(4, idxTime + 1, lastRow - 3, 1).getValues();
    for (var i = colVals.length - 1; i >= 0; i--) {
      if (formatCellDateStr_(colVals[i][0], true) === expTime) {
        return i + 4;
      }
    }
  }
  return -1;
}

/**
 * 실시간 화면/관리자 도구에서 부적절한 '수료 한마디' 내용만 지웁니다. (익명 설문 통계는 유지)
 */
function clearShoutout_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheetName = String(data.sheetName || '').trim();
    if (!sheetName || sheetName === SHEET_DASHBOARD) {
      return { ok: false, error: '유효한 시트 이름이 아닙니다.' };
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return { ok: false, error: '시트를 찾을 수 없습니다: ' + sheetName };

    var targetRow = findTargetRow_(sheet, data.rowNum, data.expectedTime);
    if (targetRow < 4) return { ok: false, error: '해당 응답 행을 찾을 수 없습니다.' };

    var lastCol = Math.max(1, sheet.getLastColumn());
    var headers = sheet.getRange(3, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var idxShoutout = headers.indexOf('수료 한마디');
    if (idxShoutout < 0) return { ok: false, error: '수료 한마디 열을 찾을 수 없습니다.' };

    var baseBg = (targetRow % 2 === 0) ? '#ffffff' : '#f7fafb';
    sheet.getRange(targetRow, idxShoutout + 1)
      .setValue('-')
      .setBackground(baseBg)
      .setFontColor('#94a3b8')
      .setFontWeight('normal')
      .setHorizontalAlignment('center');

    invalidateLiveCache_(sheetName);
    return { ok: true, sheet: sheetName, row: targetRow };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 잘못 생성된 설문조사의 구글 시트(탭)를 삭제하고 요약대시보드를 갱신합니다.
 */
function deleteSurveySheet_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = String(data.sheetName || '').trim();
    var courseTitle = String(data.courseTitle || '').trim();
    if (sheetName === SHEET_DASHBOARD) {
      return { ok: false, error: '요약대시보드 시트는 삭제할 수 없습니다.' };
    }

    var targets = [];
    if (sheetName) {
      var exact = ss.getSheetByName(sheetName);
      if (exact && exact.getName() !== SHEET_DASHBOARD) targets.push(exact);
    } else if (courseTitle) {
      var safeTitle = courseTitle.replace(/[\\\/\?\*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
      if (safeTitle.length > 75) safeTitle = safeTitle.substring(0, 75);
      ss.getSheets().forEach(function (sh) {
        var n = sh.getName();
        if (n === SHEET_DASHBOARD) return;
        var stripped = n.replace(/^\d{2}년\s+/, '');
        if (n === safeTitle || stripped === safeTitle) {
          targets.push(sh);
        }
      });
    } else {
      return { ok: false, error: '삭제할 시트 이름 또는 설문 제목이 필요합니다.' };
    }

    if (targets.length === 0) {
      return { ok: true, deletedSheets: [], message: '삭제할 해당 시트가 스프레드시트에 없습니다.' };
    }

    // 마지막 남은 시트까지 모두 삭제되어 오류가 나지 않도록 요약대시보드를 먼저 확보
    var allCount = ss.getSheets().length;
    if (allCount - targets.length < 1) {
      refreshDashboard();
    }

    var deletedNames = [];
    targets.forEach(function (sh) {
      var n = sh.getName();
      if (ss.getSheets().length > 1) {
        ss.deleteSheet(sh);
        deletedNames.push(n);
        invalidateLiveCache_(n);
      }
    });

    invalidateLiveCache_('');
    refreshDashboard();
    return { ok: true, deletedSheets: deletedNames };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 모든 'YY년 과정명' 시트를 자동 스캔해 '요약대시보드' 시트를 최신화합니다.
 */
function refreshDashboard() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var dash = ss.getSheetByName(SHEET_DASHBOARD);
  if (!dash) {
    dash = ss.insertSheet(SHEET_DASHBOARD, 0);
  } else {
    dash.clear();
  }

  var allDataSheets = ss.getSheets().filter(function (sh) {
    return sh.getName() !== SHEET_DASHBOARD && sh.getLastRow() >= 3;
  });
  allDataSheets.sort(function (a, b) {
    return b.getName().localeCompare(a.getName(), 'ko');
  });

  // 표준 10문항 만족도 시트 vs 추가(PDF/맞춤) 설문 시트 분리
  var dataSheets = [];
  var customSheets = [];
  allDataSheets.forEach(function (sh) {
    var col9 = String(sh.getRange(3, 9).getValue() || '');
    if (col9 === '양수계획' || col9 === '개인평균') {
      dataSheets.push(sh);
    } else {
      customSheets.push(sh);
    }
  });

  var headers = [
    '연도 · 교육과정 시트',
    '응답 인원',
    '평균 점수\n(10점)',
    '100점\n환산'
  ].concat(SHORT_Q_HEADERS).concat(['개선의견\n작성건수']);

  var totalCols = headers.length; // 15열 (A~O)

  // 1행 타이틀
  dash.getRange(1, 1, 1, totalCols).merge()
    .setValue('📊 화성교통안전체험교육센터 고객만족도 연도·과정별 통합 대시보드')
    .setBackground('#0f4c5c')
    .setFontColor('#ffffff')
    .setFontSize(14)
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  dash.setRowHeight(1, 40);

  // 2행 안내
  dash.getRange(2, 1, 1, totalCols).merge()
    .setValue('※ 각 연도·교육과정 탭의 실시간 수식이 자동 연동됩니다. 새 과정 탭 추가 후 상단 [📊 화성센터 설문 관리 → 요약대시보드 새로고침]으로 언제든 갱신할 수 있습니다.')
    .setBackground('#f4f6f4')
    .setFontColor('#54656b')
    .setFontSize(9.5)
    .setVerticalAlignment('middle');
  dash.setRowHeight(2, 24);

  // 3행 헤더
  dash.getRange(3, 1, 1, totalCols)
    .setValues([headers])
    .setBackground('#1b4958')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);
  dash.setRowHeight(3, 38);

  if (dataSheets.length > 0) {
    var rows = [];
    dataSheets.forEach(function (sh) {
      var name = sh.getName();
      var escaped = "'" + name.replace(/'/g, "''") + "'";
      var isTaxi = (sh.getRange(3, 9).getValue() === '양수계획');
      var avgCol = isTaxi ? 'J' : 'I';
      var qCols = isTaxi
        ? ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T']
        : ['J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S'];
      var fbStart = isTaxi ? 'V' : 'U';
      var fbEnd = isTaxi ? 'X' : 'W';

      var rowIdx = 4 + rows.length;
      var line = [
        name,
        '=COUNTA(' + escaped + '!B4:B)',
        '=IFERROR(AVERAGE(' + escaped + '!' + avgCol + '4:' + avgCol + '), 0)',
        '=C' + rowIdx + '*10'
      ];
      qCols.forEach(function (col) {
        line.push('=IFERROR(AVERAGE(' + escaped + '!' + col + '4:' + col + '), 0)');
      });
      line.push('=COUNTIF(' + escaped + '!' + fbStart + '4:' + fbEnd + ', "<>-") - COUNTBLANK(' + escaped + '!' + fbStart + '4:' + fbEnd + ')');
      rows.push(line);
    });

    var bodyRange = dash.getRange(4, 1, rows.length, totalCols);
    bodyRange.setValues(rows)
      .setFontSize(10)
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, true, true, '#dce4e6', SpreadsheetApp.BorderStyle.SOLID);

    dash.getRange(4, 1, rows.length, 1).setHorizontalAlignment('left').setFontWeight('bold');
    dash.getRange(4, 2, rows.length, totalCols - 1).setHorizontalAlignment('center');
    dash.getRange(4, 2, rows.length, 1).setNumberFormat('#,##0"명"');
    dash.getRange(4, 3, rows.length, 1).setNumberFormat('0.00').setBackground('#e6f2f4').setFontWeight('bold');
    dash.getRange(4, 4, rows.length, 1).setNumberFormat('0.0"점"');
    dash.getRange(4, 5, rows.length, 10).setNumberFormat('0.0');
    dash.getRange(4, 15, rows.length, 1).setNumberFormat('#,##0"건"');

    for (var r = 0; r < rows.length; r++) {
      dash.setRowHeight(4 + r, 28);
    }

    // 전체 합계 / 가중평균 행
    var totRow = 4 + rows.length;
    var lastDataRow = totRow - 1;
    var totValues = [
      '전체 합계 / 가중평균',
      '=SUM(B4:B' + lastDataRow + ')',
      '=IF(B' + totRow + '=0, 0, SUMPRODUCT(B4:B' + lastDataRow + ', C4:C' + lastDataRow + ')/B' + totRow + ')',
      '=C' + totRow + '*10'
    ];
    for (var q = 0; q < 10; q++) {
      var colL = colToLetter_(5 + q);
      totValues.push('=IF($B$' + totRow + '=0, 0, SUMPRODUCT($B$4:$B$' + lastDataRow + ', ' + colL + '4:' + colL + lastDataRow + ')/$B$' + totRow + ')');
    }
    totValues.push('=SUM(O4:O' + lastDataRow + ')');

    var totRange = dash.getRange(totRow, 1, 1, totalCols);
    totRange.setValues([totValues])
      .setBackground('#dce9ec')
      .setFontColor('#0a3440')
      .setFontWeight('bold')
      .setFontSize(10.5)
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, true, true, '#0f4c5c', SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange(totRow, 1).setHorizontalAlignment('left');
    dash.getRange(totRow, 2, 1, totalCols - 1).setHorizontalAlignment('center');
    dash.getRange(totRow, 2).setNumberFormat('#,##0"명"');
    dash.getRange(totRow, 3).setNumberFormat('0.00');
    dash.getRange(totRow, 4).setNumberFormat('0.0"점"');
    dash.getRange(totRow, 5, 1, 10).setNumberFormat('0.0');
    dash.getRange(totRow, 15).setNumberFormat('#,##0"건"');
    dash.setRowHeight(totRow, 32);
  }

  // 추가(PDF/맞춤형) 설문 현황 별도 표시
  if (customSheets.length > 0) {
    var cStart = (dataSheets.length > 0 ? 4 + dataSheets.length + 3 : 5);
    dash.getRange(cStart, 1, 1, 4).merge()
      .setValue('📋 추가(PDF · 맞춤형) 설문 누적 현황')
      .setBackground('#0f4c5c')
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setVerticalAlignment('middle');
    dash.setRowHeight(cStart, 32);

    dash.getRange(cStart + 1, 1, 1, 2)
      .setValues([['연도 · 설문 시트', '응답 인원']])
      .setBackground('#dce9ec')
      .setFontColor('#0a3440')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');

    var cRows = customSheets.map(function (sh) {
      var n = sh.getName();
      var escN = "'" + n.replace(/'/g, "''") + "'";
      return [n, '=COUNTA(' + escN + '!B4:B)'];
    });
    dash.getRange(cStart + 2, 1, cRows.length, 2)
      .setValues(cRows)
      .setBorder(true, true, true, true, true, true, '#dce4e6', SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange(cStart + 2, 1, cRows.length, 1).setFontWeight('bold');
    dash.getRange(cStart + 2, 2, cRows.length, 1).setHorizontalAlignment('center').setNumberFormat('#,##0"명"');
  }

  dash.setFrozenRows(3);
  dash.setColumnWidth(1, 220);
  dash.setColumnWidth(2, 86);
  dash.setColumnWidth(3, 82);
  dash.setColumnWidth(4, 78);
  for (var w = 5; w <= 14; w++) {
    dash.setColumnWidth(w, 62);
  }
  dash.setColumnWidth(15, 88);
}

function colToLetter_(col) {
  var letter = '';
  while (col > 0) {
    var temp = (col - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    col = (col - temp - 1) / 26;
  }
  return letter;
}
