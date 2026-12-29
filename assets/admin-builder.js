/**
 * 화성센터 관리자 도구 - 모든 설문(기본 3종 + 추가 설문) 편집 · 다단계 구성 · GitHub 반영 모듈
 */
(function () {
  'use strict';

  var BUILTIN_META = {
    taxi: {
      key: 'taxi',
      defaultTitle: '개인택시 양수교육 만족도 조사',
      defaultSubtitle: '단계별로 간편하게 선택해 주세요. 약 1~2분 소요됩니다.',
      badge: '택시 양수 (기본)'
    },
    bus: {
      key: 'bus',
      defaultTitle: '버스양성과정 만족도 조사',
      defaultSubtitle: '신규 버스운전자 양성과정 수료생을 위한 설문입니다. 약 1~2분 소요됩니다.',
      badge: '버스 양성 (기본)'
    },
    general: {
      key: 'general',
      defaultTitle: '일반과정 만족도 조사',
      defaultSubtitle: '수강하신 교육과정을 선택한 뒤 단계별로 응답해 주세요. 약 1~2분 소요됩니다.',
      badge: '일반·법정 (기본)'
    }
  };

  var DEFAULT_RATINGS = window.DEFAULT_RATING_QUESTIONS || [
    '교통안전체험교육센터의 서비스는 나의 이용 목적에 부합한다.',
    '교통안전체험교육센터는 국가나 사회의 미래가치 창출을 위한 업무를 수행하고 있다.',
    '교통안전체험교육센터의 교육이 타 공공기관 교육 대비 우수하다고 생각한다.',
    '교통안전체험교육센터에서 제공하는 서비스는 이용하는데에 문제가 없다.',
    '교통안전체험교육센터 직원들의 태도는 친절하고 만족스럽다.',
    '교통안전체험교육센터는 필요한 정보나 업무처리결과를 분명하게 알려준다.',
    '교통안전체험교육센터의 시설은 쾌적하다.',
    '교육 수료 후 교통안전체험교육센터에 대해 긍정적으로 생각할 것이다.',
    '교통안전체험교육센터 직원은 내가 필요한 서비스를 제공하기 위해 최선을 다한다.',
    '교통안전체험교육센터의 교육 서비스는 전반적으로 만족스럽다.'
  ];

  var DEFAULT_COURSES =
    (window.SURVEY_CONFIG && window.SURVEY_CONFIG.COURSES) ||
    window.DEFAULT_COURSES ||
    [];

  var DEFAULT_CUSTOM_COURSES = [
    '개인택시 양수교육',
    '버스양성과정',
    '일반기본교육(전기차)',
    '법정교육(버스)',
    '법정교육(택시)',
    '법정교육(화물)',
    '버스기본교육',
    '버스심화교육',
    '버스자격교육',
    '일반기본교육',
    '일반심화교육',
    '화물기본교육',
    '화물자격교육',
    '기타(직접입력)'
  ];

  function getDefaultStandardFields() {
    return {
      courseSelect: true,
      courses: DEFAULT_CUSTOM_COURSES.slice(),
      eduDate: true,
      cohort: true,
      traineeNo: true,
      birthDate: true,
      gender: true,
      bizCareer: false,
      privCareer: false,
      includeShoutout: false,
      separateBasicStep: true
    };
  }

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    var bin = atob(b64.replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function renderQuestionEditorList(containerEl, list, options) {
    var allowPageBreak = !!(options && options.allowPageBreak);
    if (!list || list.length === 0) {
      containerEl.innerHTML =
        '<div class="builder-empty">' +
        (allowPageBreak
          ? '아직 문항이 없습니다. 아래 <strong>+ 문항 추가</strong> 또는 <strong>+ 다음 단계 나누기</strong>를 눌러 구성해 주세요.'
          : '추가된 문항이 없습니다.') +
        '</div>';
      return;
    }

    containerEl.innerHTML = list
      .map(function (q, i) {
        if (q.type === 'pagebreak') {
          return (
            '<div class="builder-q-item is-pagebreak" data-qidx="' + i + '">' +
              '<div class="builder-q-head">' +
                '<span class="builder-q-num">📄 다음 단계로 넘기기 (페이지 구분)</span>' +
                '<div class="builder-q-btns">' +
                  '<button type="button" class="mini-btn" data-act="up" data-qidx="' + i + '">↑</button>' +
                  '<button type="button" class="mini-btn" data-act="down" data-qidx="' + i + '">↓</button>' +
                  '<button type="button" class="mini-btn danger" data-act="del" data-qidx="' + i + '">삭제</button>' +
                '</div>' +
              '</div>' +
              '<input type="text" class="bq-label" data-qidx="' + i + '" value="' + esc(q.label) + '" placeholder="다음 단계 제목 입력 (예: 2단계 · 교육 만족도 평가)">' +
            '</div>'
          );
        }

        var needsOpts = q.type === 'radio' || q.type === 'checkbox';
        var isSection = q.type === 'section';
        var optsStr = (q.options || []).join(', ');
        return (
          '<div class="builder-q-item" data-qidx="' + i + '">' +
            '<div class="builder-q-head">' +
              '<span class="builder-q-num">' + (isSection ? '안내 문구 ' : '문항 ') + (i + 1) + '</span>' +
              '<div class="builder-q-btns">' +
                '<button type="button" class="mini-btn" data-act="up" data-qidx="' + i + '">↑</button>' +
                '<button type="button" class="mini-btn" data-act="down" data-qidx="' + i + '">↓</button>' +
                '<button type="button" class="mini-btn danger" data-act="del" data-qidx="' + i + '">삭제</button>' +
              '</div>' +
            '</div>' +
            '<input type="text" class="bq-label" data-qidx="' + i + '" value="' + esc(q.label) + '" placeholder="설문 문항 내용을 입력하세요">' +
            '<div class="builder-q-row">' +
              '<select class="bq-type" data-qidx="' + i + '">' +
                '<option value="text"' + (q.type === 'text' ? ' selected' : '') + '>글 입력 (짧은 한 줄)</option>' +
                '<option value="textarea"' + (q.type === 'textarea' ? ' selected' : '') + '>글 입력 (긴 의견 · 서술형)</option>' +
                '<option value="radio"' + (q.type === 'radio' ? ' selected' : '') + '>객관식 (단일 선택 · 가로 배치)</option>' +
                '<option value="checkbox"' + (q.type === 'checkbox' ? ' selected' : '') + '>객관식 (중복 선택 가능 · 가로 배치)</option>' +
                '<option value="slider10"' + (q.type === 'slider10' ? ' selected' : '') + '>0~10점 슬라이더</option>' +
                '<option value="scale5"' + (q.type === 'scale5' ? ' selected' : '') + '>5점 척도 (매우불만족~매우만족)</option>' +
                '<option value="number"' + (q.type === 'number' ? ' selected' : '') + '>숫자 입력</option>' +
                '<option value="date"' + (q.type === 'date' ? ' selected' : '') + '>날짜 선택</option>' +
                '<option value="section"' + (q.type === 'section' ? ' selected' : '') + '>안내 문구 / 소제목 (입력칸 없음)</option>' +
              '</select>' +
              (isSection
                ? ''
                : '<label class="bq-req-label"><input type="checkbox" class="bq-req" data-qidx="' + i + '"' + (q.required !== false ? ' checked' : '') + '> 필수</label>') +
            '</div>' +
            (isSection
              ? ''
              : '<div style="margin-top:8px;"><input type="text" class="bq-short" data-qidx="' + i + '" value="' + esc(q.shortLabel || '') + '" placeholder="구글 시트 요약 열 이름 (비워두면 자동 요약됨)"></div>') +
            '<div class="bq-opts-wrap" style="display:' + (needsOpts ? 'block' : 'none') + ';margin-top:8px;">' +
              '<input type="text" class="bq-opts" data-qidx="' + i + '" value="' + esc(optsStr) + '" placeholder="보기를 쉼표(,)로 구분해 입력 (예: 남자, 여자)">' +
            '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function wireQuestionEditorEvents(containerEl, getList, renderFn) {
    containerEl.addEventListener('input', function (e) {
      var list = getList();
      var idx = parseInt(e.target.dataset.qidx, 10);
      if (isNaN(idx) || !list[idx]) return;
      if (e.target.classList.contains('bq-label')) {
        list[idx].label = e.target.value;
      } else if (e.target.classList.contains('bq-short')) {
        list[idx].shortLabel = e.target.value;
      } else if (e.target.classList.contains('bq-opts')) {
        list[idx].options = e.target.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      }
    });

    containerEl.addEventListener('change', function (e) {
      var list = getList();
      var idx = parseInt(e.target.dataset.qidx, 10);
      if (isNaN(idx) || !list[idx]) return;
      if (e.target.classList.contains('bq-type')) {
        list[idx].type = e.target.value;
        renderFn();
      } else if (e.target.classList.contains('bq-req')) {
        list[idx].required = e.target.checked;
      }
    });

    containerEl.addEventListener('click', function (e) {
      var act = e.target.dataset.act;
      if (!act) return;
      var list = getList();
      var idx = parseInt(e.target.dataset.qidx, 10);
      if (act === 'del') {
        list.splice(idx, 1);
      } else if (act === 'up' && idx > 0) {
        var tmp = list[idx - 1];
        list[idx - 1] = list[idx];
        list[idx] = tmp;
      } else if (act === 'down' && idx < list.length - 1) {
        var tmp2 = list[idx + 1];
        list[idx + 1] = list[idx];
        list[idx] = tmp2;
      }
      renderFn();
    });
  }

  window.initHwaseongSurveyBuilder = function (hooks) {
    var onSurveysChanged = (hooks && hooks.onSurveysChanged) || function () {};
    var getSheetUrl = (hooks && hooks.getSheetUrl) || function () {
      return (window.SURVEY_CONFIG && window.SURVEY_CONFIG.SHEET_URL) || '';
    };
    var onSheetDeleted = (hooks && hooks.onSheetDeleted) || function () {};
    var surveysList = [];
    var hiddenBuiltins = [];
    var builtinOverrides = {};
    var editingId = null;
    var draftQuestions = [];

    // 기본 설문 편집 상태
    var editingBuiltinKey = null;
    var beRatings = [];
    var beExtras = [];

    var titleInput = document.getElementById('builderTitle');
    var badgeInput = document.getElementById('builderBadge');
    var descInput = document.getElementById('builderDesc');
    var qListEl = document.getElementById('builderQuestionsList');
    var builtinListEl = document.getElementById('builtinSurveysList');
    var savedListEl = document.getElementById('savedSurveysList');

    var beCard = document.getElementById('builtinEditorCard');
    var beHeading = document.getElementById('builtinEditorHeading');
    var beTitle = document.getElementById('beTitle');
    var beSubtitle = document.getElementById('beSubtitle');
    var beCoursesWrap = document.getElementById('beCoursesWrap');
    var beCourses = document.getElementById('beCourses');
    var beRatingListEl = document.getElementById('beRatingList');
    var beExtraListEl = document.getElementById('beExtraList');
    var beIncludeShoutoutEl = document.getElementById('beIncludeShoutout');
    var beShoutoutPrompt = document.getElementById('beShoutoutPrompt');

    // 새 설문 기본 틀(블록) 선택 요소
    var sfCourseSelectEl = document.getElementById('sfCourseSelect');
    var sfEduDateEl = document.getElementById('sfEduDate');
    var sfCohortEl = document.getElementById('sfCohort');
    var sfTraineeNoEl = document.getElementById('sfTraineeNo');
    var sfBirthDateEl = document.getElementById('sfBirthDate');
    var sfGenderEl = document.getElementById('sfGender');
    var sfBizCareerEl = document.getElementById('sfBizCareer');
    var sfPrivCareerEl = document.getElementById('sfPrivCareer');
    var sfIncludeShoutoutEl = document.getElementById('sfIncludeShoutout');
    var sfSeparateBasicStepEl = document.getElementById('sfSeparateBasicStep');
    var sfCoursesWrapEl = document.getElementById('sfCoursesWrap');
    var sfCoursesEl = document.getElementById('sfCourses');

    function syncStdChipStyles() {
      document.querySelectorAll('.std-field-chip input[type="checkbox"]').forEach(function (cb) {
        var chip = cb.closest('.std-field-chip');
        if (chip) chip.classList.toggle('checked', cb.checked);
      });
      if (sfCoursesWrapEl && sfCourseSelectEl) {
        sfCoursesWrapEl.style.display = sfCourseSelectEl.checked ? 'block' : 'none';
      }
    }

    function applyStandardFieldsToForm(sf) {
      if (!sfCourseSelectEl) return;
      var def = getDefaultStandardFields();
      var src = sf || def;
      sfCourseSelectEl.checked = !!src.courseSelect;
      sfEduDateEl.checked = !!src.eduDate;
      sfCohortEl.checked = !!src.cohort;
      sfTraineeNoEl.checked = !!src.traineeNo;
      sfBirthDateEl.checked = !!src.birthDate;
      sfGenderEl.checked = !!src.gender;
      sfBizCareerEl.checked = !!src.bizCareer;
      sfPrivCareerEl.checked = !!src.privCareer;
      sfIncludeShoutoutEl.checked = !!src.includeShoutout;
      sfSeparateBasicStepEl.checked = src.separateBasicStep !== false;

      var courseList = Array.isArray(src.courses) && src.courses.length > 0
        ? src.courses
        : DEFAULT_CUSTOM_COURSES;
      if (sfCoursesEl) sfCoursesEl.value = courseList.join('\n');
      syncStdChipStyles();
    }

    function readStandardFieldsFromForm() {
      if (!sfCourseSelectEl) return getDefaultStandardFields();
      var courseLines = sfCoursesEl
        ? sfCoursesEl.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean)
        : [];
      return {
        courseSelect: sfCourseSelectEl.checked,
        courses: courseLines.length > 0 ? courseLines : DEFAULT_CUSTOM_COURSES.slice(),
        eduDate: sfEduDateEl.checked,
        cohort: sfCohortEl.checked,
        traineeNo: sfTraineeNoEl.checked,
        birthDate: sfBirthDateEl.checked,
        gender: sfGenderEl.checked,
        bizCareer: sfBizCareerEl.checked,
        privCareer: sfPrivCareerEl.checked,
        includeShoutout: sfIncludeShoutoutEl.checked,
        separateBasicStep: sfSeparateBasicStepEl.checked
      };
    }

    var ghOwnerEl = document.getElementById('ghOwner');
    var ghRepoEl = document.getElementById('ghRepo');
    var ghTokenEl = document.getElementById('ghToken');
    var ghRememberEl = document.getElementById('ghRemember');
    var ghStatusEl = document.getElementById('ghPublishStatus');

    function initGithubFields() {
      var savedOwner = localStorage.getItem('hs_gh_owner') || '';
      var savedRepo = localStorage.getItem('hs_gh_repo') || '';
      var savedToken = localStorage.getItem('hs_gh_token') || '';

      if (!savedOwner && /\.github\.io$/i.test(window.location.hostname)) {
        savedOwner = window.location.hostname.replace(/\.github\.io$/i, '');
      }
      if (!savedRepo && /\.github\.io$/i.test(window.location.hostname)) {
        var seg = window.location.pathname.split('/').filter(Boolean);
        if (seg.length > 0 && seg[0] !== 'qr.html') savedRepo = seg[0];
      }

      ghOwnerEl.value = savedOwner;
      ghRepoEl.value = savedRepo || 'hwaseong-survey';
      if (savedToken) {
        ghTokenEl.value = savedToken;
        ghRememberEl.checked = true;
      }
    }

    function saveGithubPrefs() {
      localStorage.setItem('hs_gh_owner', ghOwnerEl.value.trim());
      localStorage.setItem('hs_gh_repo', ghRepoEl.value.trim());
      if (ghRememberEl.checked && ghTokenEl.value.trim()) {
        localStorage.setItem('hs_gh_token', ghTokenEl.value.trim());
      } else {
        localStorage.removeItem('hs_gh_token');
      }
    }

    function loadExistingSurveys() {
      if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
        renderBuiltinList();
        renderSavedList();
        return;
      }
      fetch('./surveys.json?v=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : { hiddenBuiltins: [], builtinOverrides: {}, surveys: [] }; })
        .then(function (data) {
          hiddenBuiltins = Array.isArray(data && data.hiddenBuiltins) ? data.hiddenBuiltins : [];
          builtinOverrides = (data && data.builtinOverrides && typeof data.builtinOverrides === 'object') ? data.builtinOverrides : {};
          surveysList = Array.isArray(data && data.surveys) ? data.surveys : [];
          renderBuiltinList();
          renderSavedList();
          onSurveysChanged(surveysList);
        })
        .catch(function () {
          renderBuiltinList();
          renderSavedList();
        });
    }

    function renderDraftQuestions() {
      renderQuestionEditorList(qListEl, draftQuestions, { allowPageBreak: true });
    }

    function renderBeRatings() {
      if (beRatings.length === 0) {
        beRatingListEl.innerHTML = '<div class="builder-empty">평가 문항이 없습니다. 아래 버튼으로 추가해 주세요.</div>';
        return;
      }
      beRatingListEl.innerHTML = beRatings.map(function (txt, idx) {
        return (
          '<div class="builder-q-item" style="padding:10px 12px;">' +
            '<div class="builder-q-head" style="margin-bottom:6px;">' +
              '<span class="builder-q-num">평가 문항 ' + (idx + 1) + '</span>' +
              '<div class="builder-q-btns">' +
                '<button type="button" class="mini-btn" data-ract="up" data-ridx="' + idx + '">↑</button>' +
                '<button type="button" class="mini-btn" data-ract="down" data-ridx="' + idx + '">↓</button>' +
                '<button type="button" class="mini-btn danger" data-ract="del" data-ridx="' + idx + '">삭제</button>' +
              '</div>' +
            '</div>' +
            '<input type="text" class="be-rating-input" data-ridx="' + idx + '" value="' + esc(txt) + '">' +
          '</div>'
        );
      }).join('');
    }

    function renderBeExtras() {
      renderQuestionEditorList(beExtraListEl, beExtras, { allowPageBreak: false });
    }

    function openBuiltinEditor(key) {
      var meta = BUILTIN_META[key];
      if (!meta) return;
      editingBuiltinKey = key;
      var ov = builtinOverrides[key] || {};

      beHeading.textContent = meta.defaultTitle + ' 수정';
      beTitle.value = ov.title || meta.defaultTitle;
      beSubtitle.value = ov.subtitle || meta.defaultSubtitle;
      if (beIncludeShoutoutEl) {
        beIncludeShoutoutEl.checked = ov.includeShoutout !== false;
      }
      beShoutoutPrompt.value =
        ov.shoutoutPrompt ||
        '익명으로 자유롭게 남겨주세요! 교육 마무리 시간에 스크린에 함께 띄워 나눌 수 있습니다.';

      if (key === 'general') {
        beCoursesWrap.style.display = 'block';
        var cList = Array.isArray(ov.courses) && ov.courses.length > 0 ? ov.courses : DEFAULT_COURSES;
        beCourses.value = cList.join('\n');
      } else {
        beCoursesWrap.style.display = 'none';
      }

      beRatings = (Array.isArray(ov.ratingQuestions) && ov.ratingQuestions.length > 0 ? ov.ratingQuestions : DEFAULT_RATINGS).slice();
      beExtras = Array.isArray(ov.extraQuestions) ? JSON.parse(JSON.stringify(ov.extraQuestions)) : [];

      renderBeRatings();
      renderBeExtras();
      beCard.style.display = 'block';
      beCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function renderBuiltinList() {
      if (!builtinListEl) return;
      builtinListEl.innerHTML = ['taxi', 'bus', 'general'].map(function (key) {
        var b = BUILTIN_META[key];
        var ov = builtinOverrides[key];
        var isHidden = hiddenBuiltins.indexOf(key) > -1;
        var displayTitle = (ov && ov.title) ? ov.title : b.defaultTitle;
        var modifiedTag = ov ? ' <span style="color:#0f4c5c;font-size:12px;">(수정됨)</span>' : '';
        var hiddenTag = isHidden ? ' <span style="color:#d64545;font-size:12px;">(메인에서 숨김됨)</span>' : '';

        return (
          '<div class="saved-sv-row" style="' + (isHidden ? 'opacity:0.65;background:#fff5f5;border-color:#fecaca;' : '') + '">' +
            '<div class="saved-sv-info">' +
              '<strong>' + esc(displayTitle) + modifiedTag + hiddenTag + '</strong>' +
              '<span>' + esc(b.badge) + '</span>' +
            '</div>' +
            '<div class="builder-q-btns">' +
              '<button type="button" class="mini-btn" data-bact="edit" data-bkey="' + key + '">수정</button>' +
              (isHidden
                ? '<button type="button" class="mini-btn" data-bact="show" data-bkey="' + key + '">다시 표시</button>'
                : '<button type="button" class="mini-btn danger" data-bact="hide" data-bkey="' + key + '">메인에서 숨김</button>') +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    function renderSavedList() {
      if (surveysList.length === 0) {
        savedListEl.innerHTML =
          '<div class="builder-empty">등록된 추가 설문이 없습니다. 위에서 새 설문을 만들어 추가해 주세요.</div>';
        return;
      }

      savedListEl.innerHTML = surveysList
        .map(function (sv, idx) {
          var qCount = (sv.questions || []).filter(function (q) { return q.type !== 'pagebreak' && q.type !== 'section'; }).length;
          var sf = sv.standardFields || null;
          var stdCnt = 0;
          if (sf) {
            ['courseSelect', 'eduDate', 'cohort', 'traineeNo', 'birthDate', 'gender', 'bizCareer', 'privCareer'].forEach(function (k) {
              if (sf[k]) stdCnt++;
            });
          } else {
            stdCnt = 2;
          }
          var shoutTag = (sf && sf.includeShoutout) ? ' · 💬 수료소감 포함' : '';
          return (
            '<div class="saved-sv-row">' +
              '<div class="saved-sv-info">' +
                '<strong>' + esc(sv.title) + '</strong>' +
                '<span>' + esc(sv.badge || '추가 설문') + ' · 기본틀 ' + stdCnt + '항목 · 문항 ' + qCount + '개' + shoutTag + ' · ID: ' + esc(sv.id) + '</span>' +
              '</div>' +
              '<div class="builder-q-btns">' +
                '<button type="button" class="mini-btn" data-svact="edit" data-svidx="' + idx + '">수정</button>' +
                '<button type="button" class="mini-btn danger" data-svact="remove" data-svidx="' + idx + '">삭제</button>' +
              '</div>' +
            '</div>'
          );
        })
        .join('');
    }

    function buildCurrentDraftObject() {
      var title = titleInput.value.trim();
      if (!title) {
        alert('설문 제목을 입력해 주세요.');
        titleInput.focus();
        return null;
      }
      var sf = readStandardFieldsFromForm();
      var validQs = draftQuestions.filter(function (q) {
        return q.type === 'pagebreak' || (q.label && q.label.trim());
      });
      var hasRealQ = validQs.some(function (q) { return q.type !== 'pagebreak' && q.type !== 'section'; });
      var hasAnyStdField = !!(
        sf.courseSelect || sf.eduDate || sf.cohort || sf.traineeNo ||
        sf.birthDate || sf.gender || sf.bizCareer || sf.privCareer || sf.includeShoutout
      );
      if (!hasRealQ && !hasAnyStdField) {
        alert('기본 틀 항목을 선택하거나 최소 1개 이상의 응답 문항을 입력해 주세요.');
        return null;
      }
      var today = new Date().toISOString().slice(0, 10);
      return {
        id: editingId || ('sv-' + Date.now().toString(36)),
        title: title,
        badge: badgeInput.value.trim() || '추가 설문',
        description: descInput.value.trim() || '각 문항에 응답한 뒤 설문 제출 완료 버튼을 눌러주세요.',
        createdAt: today,
        standardFields: sf,
        questions: validQs.map(function (q, i) {
          var needsOpts = q.type === 'radio' || q.type === 'checkbox';
          return {
            id: 'q' + (i + 1),
            type: q.type,
            label: (q.label || '').trim() || (q.type === 'pagebreak' ? '다음 단계' : ''),
            shortLabel: (q.shortLabel || '').trim(),
            required: (q.type === 'section' || q.type === 'pagebreak') ? false : q.required !== false,
            options: needsOpts ? (q.options || []) : []
          };
        })
      };
    }

    function publishToGithub(commitMsg) {
      var owner = ghOwnerEl.value.trim();
      var repo = ghRepoEl.value.trim();
      var token = ghTokenEl.value.trim();
      if (!owner || !repo || !token) {
        ghStatusEl.className = 'diag-result err';
        ghStatusEl.textContent = '❌ GitHub 아이디, 저장소 이름, Personal Access Token을 모두 입력해 주세요.';
        return;
      }
      saveGithubPrefs();

      var apiUrl = 'https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/contents/surveys.json';
      var headers = {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      };

      ghStatusEl.className = 'diag-result';
      ghStatusEl.textContent = '⏳ GitHub 저장소의 surveys.json을 업데이트하는 중입니다...';

      fetch(apiUrl, { method: 'GET', headers: headers })
        .then(function (r) {
          if (r.status === 404) return null;
          if (!r.ok) {
            return r.json().then(function (e) {
              throw new Error((e && e.message) || ('HTTP ' + r.status));
            });
          }
          return r.json();
        })
        .then(function (existing) {
          var payloadObj = {
            hiddenBuiltins: hiddenBuiltins,
            builtinOverrides: builtinOverrides,
            surveys: surveysList
          };
          var contentStr = JSON.stringify(payloadObj, null, 2) + '\n';
          var body = {
            message: commitMsg || ('Update surveys.json (' + surveysList.length + ' custom surveys)'),
            content: utf8ToBase64(contentStr)
          };
          if (existing && existing.sha) {
            body.sha = existing.sha;
          }
          return fetch(apiUrl, {
            method: 'PUT',
            headers: headers,
            body: JSON.stringify(body)
          });
        })
        .then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) {
              throw new Error((data && data.message) || ('HTTP ' + r.status));
            }
            return data;
          });
        })
        .then(function () {
          ghStatusEl.className = 'diag-result ok';
          ghStatusEl.innerHTML =
            '🚀 <strong>GitHub 반영 완료!</strong> (추가 설문 ' + surveysList.length + '개 · 기본설문 수정 ' + Object.keys(builtinOverrides).length + '개)<br>' +
            '약 1~2분 뒤 실제 설문 페이지와 메인 화면에 자동 반영됩니다.';
        })
        .catch(function (err) {
          ghStatusEl.className = 'diag-result err';
          ghStatusEl.innerHTML =
            '❌ GitHub 저장 실패: ' + esc(err.message) + '<br>' +
            '• 토큰 만료 여부 또는 저장소 <strong>Contents: Read and write</strong>(또는 Classic <code>public_repo</code>) 권한을 확인해 주세요.<br>' +
            '• 토큰 없이 반영하려면 옆의 <strong>[💾 surveys.json 다운로드]</strong> 후 GitHub에 업로드하시면 됩니다.';
        });
    }

    // 새 설문 문항 편집기 이벤트 바인딩
    wireQuestionEditorEvents(qListEl, function () { return draftQuestions; }, renderDraftQuestions);

    // 기본 설문 추가 문항 편집기 이벤트 바인딩
    wireQuestionEditorEvents(beExtraListEl, function () { return beExtras; }, renderBeExtras);

    // 기본 설문 0~10 평가 문항 편집 이벤트
    beRatingListEl.addEventListener('input', function (e) {
      if (e.target.classList.contains('be-rating-input')) {
        var rIdx = parseInt(e.target.dataset.ridx, 10);
        if (!isNaN(rIdx)) beRatings[rIdx] = e.target.value;
      }
    });
    beRatingListEl.addEventListener('click', function (e) {
      var act = e.target.dataset.ract;
      if (!act) return;
      var rIdx = parseInt(e.target.dataset.ridx, 10);
      if (act === 'del') {
        if (beRatings.length <= 1) {
          alert('최소 1개 이상의 평가 문항이 필요합니다.');
          return;
        }
        beRatings.splice(rIdx, 1);
      } else if (act === 'up' && rIdx > 0) {
        var t1 = beRatings[rIdx - 1];
        beRatings[rIdx - 1] = beRatings[rIdx];
        beRatings[rIdx] = t1;
      } else if (act === 'down' && rIdx < beRatings.length - 1) {
        var t2 = beRatings[rIdx + 1];
        beRatings[rIdx + 1] = beRatings[rIdx];
        beRatings[rIdx] = t2;
      }
      renderBeRatings();
    });

    document.getElementById('beAddRatingBtn').addEventListener('click', function () {
      beRatings.push('새로운 평가 문항을 입력해 주세요.');
      renderBeRatings();
    });

    document.getElementById('beAddExtraBtn').addEventListener('click', function () {
      beExtras.push({
        id: 'ex' + (beExtras.length + 1),
        type: 'text',
        label: '',
        shortLabel: '',
        required: false,
        options: []
      });
      renderBeExtras();
    });

    document.getElementById('beApplyBtn').addEventListener('click', function () {
      if (!editingBuiltinKey) return;
      var cleanRatings = beRatings.map(function (s) { return s.trim(); }).filter(Boolean);
      if (cleanRatings.length === 0) {
        alert('평가 문항을 최소 1개 이상 입력해 주세요.');
        return;
      }
      var cleanExtras = beExtras.filter(function (q) { return q.label && q.label.trim(); }).map(function (q, i) {
        var needsOpts = q.type === 'radio' || q.type === 'checkbox';
        return {
          id: 'ex' + (i + 1),
          type: q.type,
          label: q.label.trim(),
          shortLabel: (q.shortLabel || '').trim(),
          required: q.type === 'section' ? false : q.required !== false,
          options: needsOpts ? (q.options || []) : []
        };
      });

      var ov = {
        title: beTitle.value.trim(),
        subtitle: beSubtitle.value.trim(),
        ratingQuestions: cleanRatings,
        extraQuestions: cleanExtras,
        includeShoutout: beIncludeShoutoutEl ? beIncludeShoutoutEl.checked : true,
        shoutoutPrompt: beShoutoutPrompt.value.trim()
      };
      if (editingBuiltinKey === 'general') {
        ov.courses = beCourses.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      }
      builtinOverrides[editingBuiltinKey] = ov;
      beCard.style.display = 'none';
      renderBuiltinList();

      ghStatusEl.className = 'diag-result ok';
      ghStatusEl.innerHTML =
        '✅ <strong>' + esc(ov.title || BUILTIN_META[editingBuiltinKey].defaultTitle) + '</strong> 수정 내용이 임시 반영되었습니다.<br>' +
        '실제 사이트에 반영하려면 아래 <strong>[🚀 GitHub에 바로 저장 · 배포하기]</strong>를 눌러주세요.';
      ghStatusEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    document.getElementById('beResetBtn').addEventListener('click', function () {
      if (!editingBuiltinKey) return;
      if (!confirm('이 기본 설문을 처음 기본값으로 복원할까요?')) return;
      delete builtinOverrides[editingBuiltinKey];
      beCard.style.display = 'none';
      renderBuiltinList();
      ghStatusEl.className = 'diag-result';
      ghStatusEl.textContent = '↺ 기본값으로 복원되었습니다. [GitHub에 바로 저장]을 누르면 실제 사이트에 반영됩니다.';
    });

    document.getElementById('beCancelBtn').addEventListener('click', function () {
      beCard.style.display = 'none';
      editingBuiltinKey = null;
    });

    // 새 설문 버튼 이벤트
    document.getElementById('addQuestionBtn').addEventListener('click', function () {
      draftQuestions.push({
        id: 'q' + (draftQuestions.length + 1),
        type: 'text',
        label: '',
        shortLabel: '',
        required: true,
        options: []
      });
      renderDraftQuestions();
    });

    document.getElementById('addPageBreakBtn').addEventListener('click', function () {
      var stepCount = draftQuestions.filter(function (q) { return q.type === 'pagebreak'; }).length + 2;
      draftQuestions.push({
        id: 'pb_' + Date.now().toString(36),
        type: 'pagebreak',
        label: stepCount + '단계',
        required: false,
        options: []
      });
      renderDraftQuestions();
    });

    document.getElementById('previewSurveyBtn').addEventListener('click', function () {
      var obj = buildCurrentDraftObject();
      if (!obj) return;
      sessionStorage.setItem('hs_preview_survey', JSON.stringify(obj));
      window.open('./custom/?preview=1', '_blank');
    });

    document.getElementById('addToListBtn').addEventListener('click', function () {
      var obj = buildCurrentDraftObject();
      if (!obj) return;
      var existIdx = -1;
      for (var i = 0; i < surveysList.length; i++) {
        if (surveysList[i].id === obj.id) {
          existIdx = i;
          break;
        }
      }
      if (existIdx > -1) {
        surveysList[existIdx] = obj;
      } else {
        surveysList.push(obj);
      }
      editingId = null;
      titleInput.value = '';
      badgeInput.value = '추가 설문';
      descInput.value = '';
      draftQuestions = [];
      applyStandardFieldsToForm(getDefaultStandardFields());
      renderDraftQuestions();
      renderSavedList();
      onSurveysChanged(surveysList);

      ghStatusEl.className = 'diag-result ok';
      ghStatusEl.innerHTML =
        '✅ <strong>' + esc(obj.title) + '</strong> 설문이 목록에 반영되었습니다.<br>' +
        '실제 사이트에 반영하려면 아래 <strong>[🚀 GitHub에 바로 저장 · 배포하기]</strong>를 눌러주세요.';
    });

    // 기본 설문 수정 / 숨김 / 표시
    if (builtinListEl) {
      builtinListEl.addEventListener('click', function (e) {
        var bact = e.target.dataset.bact;
        var bkey = e.target.dataset.bkey;
        if (!bact || !bkey) return;

        if (bact === 'edit') {
          openBuiltinEditor(bkey);
          return;
        }
        if (bact === 'hide') {
          if (hiddenBuiltins.indexOf(bkey) === -1) hiddenBuiltins.push(bkey);
        } else if (bact === 'show') {
          hiddenBuiltins = hiddenBuiltins.filter(function (k) { return k !== bkey; });
        }
        renderBuiltinList();

        if (ghOwnerEl.value.trim() && ghRepoEl.value.trim() && ghTokenEl.value.trim()) {
          if (confirm('변경한 기본 설문 표시 상태를 지금 바로 GitHub 사이트에 반영할까요?')) {
            publishToGithub('Toggle built-in survey visibility: ' + bkey);
            return;
          }
        }
        ghStatusEl.className = 'diag-result';
        ghStatusEl.innerHTML =
          'ℹ️ 변경사항이 대기 중입니다. 아래 <strong>[🚀 GitHub에 바로 저장 · 배포하기]</strong>를 누르면 실제 메인 화면에 반영됩니다.';
      });
    }

    // 추가 설문 수정 / 삭제
    savedListEl.addEventListener('click', function (e) {
      var act = e.target.dataset.svact;
      if (!act) return;
      var idx = parseInt(e.target.dataset.svidx, 10);
      var sv = surveysList[idx];
      if (!sv) return;

      if (act === 'edit') {
        editingId = sv.id;
        titleInput.value = sv.title;
        badgeInput.value = sv.badge || '추가 설문';
        descInput.value = sv.description || '';
        applyStandardFieldsToForm(
          sv.standardFields || {
            courseSelect: false,
            courses: DEFAULT_CUSTOM_COURSES.slice(),
            eduDate: true,
            cohort: true,
            traineeNo: false,
            birthDate: false,
            gender: false,
            bizCareer: false,
            privCareer: false,
            includeShoutout: false,
            separateBasicStep: false
          }
        );
        draftQuestions = JSON.parse(JSON.stringify(sv.questions || []));
        renderDraftQuestions();
        titleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (act === 'remove') {
        if (!confirm('"' + sv.title + '" 설문을 삭제할까요?')) return;
        surveysList.splice(idx, 1);
        renderSavedList();
        onSurveysChanged(surveysList);

        var sheetUrl = String(getSheetUrl() || '').trim();
        var hasValidSheet =
          sheetUrl.indexOf('https://script.google.com/macros/s/') === 0 &&
          sheetUrl.indexOf('YOUR_GOOGLE_APPS_SCRIPT') === -1;

        var sheetTask = Promise.resolve(null);
        if (hasValidSheet && confirm('구글 스프레드시트에 있는 "' + sv.title + '" 시트(응답 데이터 포함)도 함께 삭제할까요?\n\n[확인] 구글 시트도 함께 삭제\n[취소] 설문 목록에서만 삭제 (시트 보존)')) {
          ghStatusEl.className = 'diag-result';
          ghStatusEl.textContent = '⏳ 구글 스프레드시트에서 "' + sv.title + '" 시트를 삭제하는 중...';
          sheetTask = fetch(sheetUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'deleteSheet', courseTitle: sv.title })
          })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
            .then(function (res) {
              if (!res || !res.ok) throw new Error((res && res.error) || '시트 삭제 실패');
              onSheetDeleted();
              return res;
            })
            .catch(function (err) {
              return { ok: false, error: err.message };
            });
        }

        sheetTask.then(function (sheetRes) {
          var sheetNotice = '';
          if (sheetRes) {
            if (sheetRes.ok) {
              var deletedList = Array.isArray(sheetRes.deletedSheets) ? sheetRes.deletedSheets : [];
              sheetNotice = deletedList.length > 0
                ? '📊 구글 시트 삭제 완료: <strong>' + esc(deletedList.join(', ')) + '</strong><br>'
                : 'ℹ️ 구글 스프레드시트에 해당 설문 시트가 아직 생성되지 않아 시트 삭제를 건너뛰었습니다.<br>';
            } else {
              sheetNotice = '⚠️ 구글 시트 삭제 실패 (' + esc(sheetRes.error) + ') — [📊 시트 연동·점검] 탭에서 직접 삭제하거나 Code.gs를 재배포해 주세요.<br>';
            }
          }

          if (ghOwnerEl.value.trim() && ghRepoEl.value.trim() && ghTokenEl.value.trim()) {
            if (confirm('삭제된 내용을 지금 바로 GitHub 사이트에 반영할까요?')) {
              publishToGithub('Delete survey: ' + sv.title);
              return;
            }
          }
          ghStatusEl.className = (sheetRes && !sheetRes.ok) ? 'diag-result err' : 'diag-result';
          ghStatusEl.innerHTML =
            sheetNotice +
            '🗑️ <strong>' + esc(sv.title) + '</strong> 설문이 목록에서 삭제되었습니다.<br>' +
            '아래 <strong>[🚀 GitHub에 바로 저장 · 배포하기]</strong>를 누르면 실제 사이트에서도 사라집니다.';
        });
      }
    });

    document.getElementById('downloadJsonBtn').addEventListener('click', function () {
      var jsonStr = JSON.stringify({
        hiddenBuiltins: hiddenBuiltins,
        builtinOverrides: builtinOverrides,
        surveys: surveysList
      }, null, 2);
      var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'surveys.json';
      a.click();
      ghStatusEl.className = 'diag-result ok';
      ghStatusEl.innerHTML =
        '💾 <code>surveys.json</code> 파일이 다운로드되었습니다.<br>' +
        'GitHub 저장소 메인 화면 → <strong>Add file → Upload files</strong>에서 이 파일만 끌어다 놓으면 바로 반영됩니다.';
    });

    document.getElementById('publishGithubBtn').addEventListener('click', function () {
      publishToGithub();
    });

    document.getElementById('syncFromGithubBtn').addEventListener('click', function () {
      var owner = ghOwnerEl.value.trim();
      var repo = ghRepoEl.value.trim();
      var token = ghTokenEl.value.trim();
      if (!owner || !repo) {
        ghStatusEl.className = 'diag-result err';
        ghStatusEl.textContent = '❌ GitHub 아이디와 저장소 이름을 입력해 주세요.';
        return;
      }
      var headers = { Accept: 'application/vnd.github+json' };
      if (token) headers.Authorization = 'Bearer ' + token;

      ghStatusEl.className = 'diag-result';
      ghStatusEl.textContent = '⏳ GitHub에서 현재 surveys.json을 불러오는 중...';

      fetch('https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/contents/surveys.json', { headers: headers })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          var parsed = JSON.parse(base64ToUtf8(data.content || ''));
          hiddenBuiltins = Array.isArray(parsed && parsed.hiddenBuiltins) ? parsed.hiddenBuiltins : [];
          builtinOverrides = (parsed && parsed.builtinOverrides && typeof parsed.builtinOverrides === 'object') ? parsed.builtinOverrides : {};
          surveysList = Array.isArray(parsed && parsed.surveys) ? parsed.surveys : [];
          renderBuiltinList();
          renderSavedList();
          onSurveysChanged(surveysList);
          ghStatusEl.className = 'diag-result ok';
          ghStatusEl.textContent =
            '✅ GitHub에서 추가 설문 ' + surveysList.length + '건, 기본설문 수정 ' + Object.keys(builtinOverrides).length + '건을 불러왔습니다.';
        })
        .catch(function (err) {
          ghStatusEl.className = 'diag-result err';
          ghStatusEl.textContent = '❌ 불러오기 실패 (' + err.message + ') - 아직 surveys.json이 GitHub에 없거나 저장소 이름이 다릅니다.';
        });
    });

    document.querySelectorAll('.std-field-chip input[type="checkbox"]').forEach(function (cb) {
      cb.addEventListener('change', syncStdChipStyles);
    });
    var stdDefaultBtn = document.getElementById('stdPresetDefaultBtn');
    if (stdDefaultBtn) {
      stdDefaultBtn.addEventListener('click', function () {
        applyStandardFieldsToForm(getDefaultStandardFields());
      });
    }
    var stdAllBtn = document.getElementById('stdPresetAllBtn');
    if (stdAllBtn) {
      stdAllBtn.addEventListener('click', function () {
        applyStandardFieldsToForm({
          courseSelect: true,
          courses: DEFAULT_CUSTOM_COURSES.slice(),
          eduDate: true,
          cohort: true,
          traineeNo: true,
          birthDate: true,
          gender: true,
          bizCareer: true,
          privCareer: true,
          includeShoutout: true,
          separateBasicStep: true
        });
      });
    }
    var stdNoneBtn = document.getElementById('stdPresetNoneBtn');
    if (stdNoneBtn) {
      stdNoneBtn.addEventListener('click', function () {
        applyStandardFieldsToForm({
          courseSelect: false,
          courses: DEFAULT_CUSTOM_COURSES.slice(),
          eduDate: false,
          cohort: false,
          traineeNo: false,
          birthDate: false,
          gender: false,
          bizCareer: false,
          privCareer: false,
          includeShoutout: false,
          separateBasicStep: false
        });
      });
    }

    initGithubFields();
    applyStandardFieldsToForm(getDefaultStandardFields());
    renderDraftQuestions();
    renderBuiltinList();
    loadExistingSurveys();
  };
})();
