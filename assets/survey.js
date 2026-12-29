(function () {
  'use strict';

  var DEFAULT_RATING_QUESTIONS = [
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

  var DEFAULT_COURSES = [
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

  var SCALE5_LABELS = ['매우\n불만족', '불만족', '보통', '만족', '매우\n만족'];

  window.DEFAULT_RATING_QUESTIONS = DEFAULT_RATING_QUESTIONS.slice();
  window.DEFAULT_COURSES = DEFAULT_COURSES.slice();

  function isConfigured(url) {
    return (
      typeof url === 'string' &&
      url.indexOf('https://script.google.com/macros/s/') === 0 &&
      url.indexOf('YOUR_GOOGLE_APPS_SCRIPT') === -1
    );
  }

  function formatToday() {
    var t = new Date();
    return (
      t.getFullYear() +
      '-' +
      String(t.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(t.getDate()).padStart(2, '0')
    );
  }

  function getScoreLevel(val) {
    if (val <= 3) return { cls: 'low', color: '#d64545', label: val + '점 · 불만족' };
    if (val <= 6) return { cls: 'mid', color: '#d97706', label: val + '점 · 보통' };
    if (val <= 8) return { cls: 'high', color: '#0f4c5c', label: val + '점 · 만족' };
    return { cls: 'high', color: '#0f4c5c', label: val + '점 · 매우 만족' };
  }

  function createSubmissionId() {
    return (
      'HS-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 8).toUpperCase()
    );
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizePositiveIntStr(val) {
    var digits = String(val || '').replace(/\D+/g, '');
    if (!digits) return '';
    var num = parseInt(digits, 10);
    if (isNaN(num) || num <= 0) return '';
    return String(num);
  }

  function bindNumericOnlyInput(el) {
    if (!el) return;
    el.addEventListener('input', function () {
      var cleaned = this.value.replace(/\D+/g, '');
      if (this.value !== cleaned) this.value = cleaned;
    });
    el.addEventListener('blur', function () {
      this.value = normalizePositiveIntStr(this.value);
    });
  }

  function pickChoiceGridClass(opts) {
    var allShort = opts.every(function (o) { return String(o).length <= 6; });
    if (opts.length === 3 && allShort) return 'choice-inline-3';
    return 'choice-inline-2';
  }

  window.initHwaseongSurvey = function (options) {
    // surveyType: 'taxi' | 'bus' | 'general'
    var surveyType = options.surveyType;
    var config = window.SURVEY_CONFIG || {};
    var sheetUrl = config.SHEET_URL || '';
    var queryParams = new URLSearchParams(window.location.search);

    var centerEl = document.getElementById('centerName');
    if (centerEl && config.CENTER_NAME) {
      centerEl.textContent = config.CENTER_NAME;
    }

    var demoBanner = document.getElementById('demoBanner');
    if (demoBanner && !isConfigured(sheetUrl)) {
      demoBanner.classList.add('show');
    }

    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      fetch('../surveys.json?v=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          var ov = data && data.builtinOverrides && data.builtinOverrides[surveyType];
          bootSurvey(ov || null);
        })
        .catch(function () {
          bootSurvey(null);
        });
    } else {
      bootSurvey(null);
    }

    function bootSurvey(override) {
      var ratingQuestions =
        override && Array.isArray(override.ratingQuestions) && override.ratingQuestions.length > 0
          ? override.ratingQuestions
          : DEFAULT_RATING_QUESTIONS;
      var extraQuestions =
        override && Array.isArray(override.extraQuestions) ? override.extraQuestions : [];

      var ratings = {};
      var extraAnswersMap = {};
      var panels = Array.prototype.slice.call(document.querySelectorAll('.step-panel'));
      var stepPills = Array.prototype.slice.call(document.querySelectorAll('.step-pill'));
      var currentStep = 0;
      var activeSubmissionId = null;

      var includeShoutout = !(override && override.includeShoutout === false);
      var shoutCardEl = document.querySelector('.shoutout-card');
      if (shoutCardEl) {
        shoutCardEl.style.display = includeShoutout ? 'block' : 'none';
      }

      // 기본 설문 제목/부제/한마디 안내문 커스텀 덮어쓰기
      if (override) {
        if (override.title) {
          var titleEl = document.getElementById('surveyTitle');
          if (titleEl) titleEl.textContent = override.title;
          document.title = override.title + ' - ' + (config.CENTER_NAME || '화성교통안전체험교육센터');
        }
        if (override.subtitle) {
          var subEl = document.getElementById('surveySubtitle');
          if (subEl) subEl.textContent = override.subtitle;
        }
        if (override.shoutoutPrompt) {
          var shDesc = document.getElementById('shoutoutDesc');
          if (shDesc) shDesc.textContent = override.shoutoutPrompt;
        }
      }

      function clearErr(id) {
        var el = document.getElementById(id);
        if (el) el.classList.remove('show');
      }

      // 일반과정: 교육과정 드롭다운 구성 + URL 파라미터 자동 선택
      var courseSelect = document.getElementById('courseName');
      var courseEtcBox = document.getElementById('courseEtcBox');
      var courseEtcText = document.getElementById('courseEtcText');

      if (surveyType === 'general' && courseSelect) {
        var courses =
          override && Array.isArray(override.courses) && override.courses.length > 0
            ? override.courses
            : Array.isArray(config.COURSES) && config.COURSES.length > 0
            ? config.COURSES
            : DEFAULT_COURSES;

        courses.forEach(function (c) {
          var opt = document.createElement('option');
          opt.value = c;
          opt.textContent = c;
          courseSelect.appendChild(opt);
        });

        var preCourse = queryParams.get('course');
        if (preCourse) {
          if (courses.indexOf(preCourse) > -1) {
            courseSelect.value = preCourse;
          } else {
            var customOpt = document.createElement('option');
            customOpt.value = preCourse;
            customOpt.textContent = preCourse;
            courseSelect.insertBefore(customOpt, courseSelect.children[1] || null);
            courseSelect.value = preCourse;
          }
        }

        courseSelect.addEventListener('change', function () {
          clearErr('err-courseName');
          if (courseEtcBox) {
            courseEtcBox.classList.toggle('show', this.value === '기타(직접입력)');
          }
          updateProgress();
        });

        if (courseEtcText) {
          courseEtcText.addEventListener('input', function () {
            clearErr('err-courseName');
            updateProgress();
          });
        }
      }

      // 교육 수료 날짜 및 교육 기수 기본값
      var eduDateEl = document.getElementById('eduDate');
      var preDate = queryParams.get('date');
      eduDateEl.value = /^\d{4}-\d{2}-\d{2}$/.test(preDate || '') ? preDate : formatToday();
      eduDateEl.addEventListener('change', function () {
        clearErr('err-eduDate');
        updateProgress();
      });

      var cohortEl = document.getElementById('cohort');
      var preCohort = normalizePositiveIntStr(queryParams.get('cohort'));
      if (cohortEl) {
        if (preCohort) cohortEl.value = preCohort;
        bindNumericOnlyInput(cohortEl);
      }

      // 한 줄 고정 0~10점 슬라이더 + 클릭 가능 눈금 렌더링
      var rc = document.getElementById('ratingContainer');
      rc.innerHTML = '';
      ratingQuestions.forEach(function (q, i) {
        var card = document.createElement('div');
        card.className = 'rating-card';
        card.id = 'rq' + i;

        var ticksHtml = '';
        for (var s = 0; s <= 10; s++) {
          ticksHtml +=
            '<button type="button" class="tick-btn" data-idx="' +
            i +
            '" data-score="' +
            s +
            '">' +
            s +
            '</button>';
        }

        card.innerHTML =
          '<div class="rating-top">' +
          '<div class="rating-q"><span class="rating-q-num">' +
          (i + 1) +
          '.</span>' +
          escapeHtml(q) +
          '<span class="required">*</span></div>' +
          '<div class="rating-status-row">' +
          '<span class="rating-hint" id="hint' +
          i +
          '">슬라이더를 좌우로 밀거나 숫자를 눌러주세요</span>' +
          '<span class="score-pill" id="pill' +
          i +
          '">미선택</span>' +
          '</div>' +
          '</div>' +
          '<div class="slider-wrap">' +
          '<input type="range" class="score-slider" id="sl' +
          i +
          '" min="0" max="10" step="1" value="5" data-idx="' +
          i +
          '" aria-label="' +
          (i + 1) +
          '번 문항 점수">' +
          '</div>' +
          '<div class="slider-ticks">' +
          ticksHtml +
          '</div>' +
          '<div class="score-scale-labels"><span class="low">◀ 0 매우 불만족</span><span>5 보통</span><span class="high">10 매우 만족 ▶</span></div>' +
          '<div class="error-msg" id="err-r' +
          i +
          '">점수를 선택해 주세요</div>';
        rc.appendChild(card);
      });

      function selectScore(idx, val) {
        val = Math.min(10, Math.max(0, val));
        ratings[idx] = String(val);

        var card = document.getElementById('rq' + idx);
        var pill = document.getElementById('pill' + idx);
        var hint = document.getElementById('hint' + idx);
        var slider = document.getElementById('sl' + idx);
        var level = getScoreLevel(val);
        var pct = val * 10;

        card.classList.add('answered');
        card.classList.remove('has-error');
        clearErr('err-r' + idx);

        if (slider) {
          slider.value = val;
          slider.style.setProperty('--thumb-color', level.color);
          slider.style.background =
            'linear-gradient(to right, ' +
            level.color +
            ' 0%, ' +
            level.color +
            ' ' +
            pct +
            '%, #dce4e6 ' +
            pct +
            '%, #dce4e6 100%)';
        }

        if (hint) {
          hint.textContent = '선택 완료';
          hint.style.color = level.color;
        }

        pill.className = 'score-pill ' + level.cls;
        pill.textContent = level.label;

        card.querySelectorAll('.tick-btn').forEach(function (b) {
          var isSel = parseInt(b.dataset.score, 10) === val;
          b.className = 'tick-btn' + (isSel ? ' active ' + level.cls : '');
        });

        updateRatingCounter();
        updateProgress();
      }

      function updateRatingCounter() {
        var doneCount = 0;
        for (var i = 0; i < ratingQuestions.length; i++) {
          if (ratings[i] !== undefined) doneCount++;
        }
        var counterEl = document.getElementById('ratingCounter');
        if (counterEl) {
          counterEl.innerHTML =
            '평가 완료 <strong>' + doneCount + '</strong> / ' + ratingQuestions.length + '문항';
        }
      }

      rc.addEventListener('input', function (e) {
        if (e.target.classList.contains('score-slider')) {
          selectScore(parseInt(e.target.dataset.idx, 10), parseInt(e.target.value, 10));
        }
      });

      rc.addEventListener('change', function (e) {
        if (e.target.classList.contains('score-slider')) {
          selectScore(parseInt(e.target.dataset.idx, 10), parseInt(e.target.value, 10));
        }
      });

      rc.addEventListener('click', function (e) {
        var tick = e.target.closest('.tick-btn');
        if (tick) {
          selectScore(parseInt(tick.dataset.idx, 10), parseInt(tick.dataset.score, 10));
          return;
        }
        if (e.target.classList.contains('score-slider')) {
          selectScore(parseInt(e.target.dataset.idx, 10), parseInt(e.target.value, 10));
        }
      });

      document.getElementById('allSatisfiedBtn').addEventListener('click', function () {
        for (var k = 0; k < ratingQuestions.length; k++) {
          selectScore(k, 10);
        }
      });

      // 기본 설문에 관리자 추가 문항(extraQuestions)이 있으면 마지막 단계에 렌더링
      var extraContainer = document.getElementById('extraQuestionsContainer');
      if (extraContainer && extraQuestions.length > 0) {
        extraContainer.style.display = 'block';
        extraContainer.innerHTML = '';

        extraQuestions.forEach(function (eq, eIdx) {
          if (eq.type === 'section') {
            var sec = document.createElement('div');
            sec.className = 'section-notice';
            sec.textContent = eq.label || '';
            extraContainer.appendChild(sec);
            return;
          }

          var wrap = document.createElement('div');
          wrap.className = eq.type === 'slider10' ? 'rating-card' : 'question';
          wrap.id = 'exwrap_' + eIdx;
          var reqMark = eq.required !== false ? '<span class="required">*</span>' : '';

          if (eq.type === 'slider10') {
            var exTicks = '';
            for (var s = 0; s <= 10; s++) {
              exTicks += '<button type="button" class="tick-btn" data-eidx="' + eIdx + '" data-val="' + s + '">' + s + '</button>';
            }
            wrap.innerHTML =
              '<div class="rating-top">' +
              '<div class="rating-q">' + escapeHtml(eq.label) + reqMark + '</div>' +
              '<div class="rating-status-row">' +
              '<span class="rating-hint" id="exhint_' + eIdx + '">슬라이더를 밀거나 숫자를 눌러주세요</span>' +
              '<span class="score-pill" id="expill_' + eIdx + '">미선택</span>' +
              '</div></div>' +
              '<div class="slider-wrap"><input type="range" class="score-slider" id="exsl_' + eIdx + '" min="0" max="10" step="1" value="5" data-eidx="' + eIdx + '"></div>' +
              '<div class="slider-ticks">' + exTicks + '</div>' +
              '<div class="score-scale-labels"><span class="low">◀ 0 매우 불만족</span><span>5 보통</span><span class="high">10 매우 만족 ▶</span></div>' +
              '<div class="error-msg" id="exerr_' + eIdx + '">점수를 선택해 주세요</div>';
          } else if (eq.type === 'scale5') {
            var s5Btns = '';
            for (var k = 1; k <= 5; k++) {
              s5Btns +=
                '<button type="button" class="scale5-btn" data-eidx="' + eIdx + '" data-val="' + k + '">' +
                '<span class="scale5-num">' + k + '</span>' +
                '<span class="scale5-txt">' + SCALE5_LABELS[k - 1].replace('\n', '<br>') + '</span>' +
                '</button>';
            }
            wrap.innerHTML =
              '<label class="q-label">' + escapeHtml(eq.label) + reqMark + '</label>' +
              '<div class="scale5-row">' + s5Btns + '</div>' +
              '<div class="error-msg" id="exerr_' + eIdx + '">항목을 선택해 주세요</div>';
          } else if (eq.type === 'radio' || eq.type === 'checkbox') {
            var isMulti = eq.type === 'checkbox';
            var opts = Array.isArray(eq.options) && eq.options.length > 0 ? eq.options : ['예', '아니오'];
            var gridCls = pickChoiceGridClass(opts);
            var tiles = opts.map(function (opt) {
              var isLong = String(opt).length >= 16;
              return (
                '<label class="choice-tile' + (isLong ? ' full' : '') + '">' +
                '<input type="' + (isMulti ? 'checkbox' : 'radio') + '" name="exq_' + eIdx + '" value="' + escapeHtml(opt) + '" data-eidx="' + eIdx + '">' +
                '<span class="choice-check' + (isMulti ? ' square' : '') + '">✓</span>' +
                '<span class="choice-text">' + escapeHtml(opt) + '</span>' +
                '</label>'
              );
            }).join('');
            wrap.innerHTML =
              '<label class="q-label">' + escapeHtml(eq.label) + reqMark +
              (isMulti ? '<span class="multi-hint">중복 선택 가능</span>' : '') +
              '</label>' +
              '<div class="' + gridCls + '">' + tiles + '</div>' +
              '<div class="error-msg" id="exerr_' + eIdx + '">' + (isMulti ? '하나 이상 선택해 주세요' : '항목을 선택해 주세요') + '</div>';
          } else if (eq.type === 'textarea') {
            wrap.innerHTML =
              '<label class="q-label" for="exin_' + eIdx + '">' + escapeHtml(eq.label) + reqMark + '</label>' +
              '<textarea id="exin_' + eIdx + '" data-eidx="' + eIdx + '" placeholder="내용을 자유롭게 작성해 주세요"></textarea>' +
              '<div class="error-msg" id="exerr_' + eIdx + '">내용을 입력해 주세요</div>';
          } else if (eq.type === 'number' || eq.type === 'date' || eq.type === 'text') {
            var inputMode = eq.type === 'number' ? ' inputmode="numeric"' : '';
            wrap.innerHTML =
              '<label class="q-label" for="exin_' + eIdx + '">' + escapeHtml(eq.label) + reqMark + '</label>' +
              '<input type="' + eq.type + '" id="exin_' + eIdx + '" data-eidx="' + eIdx + '"' + inputMode + ' placeholder="내용을 입력해 주세요">' +
              '<div class="error-msg" id="exerr_' + eIdx + '">내용을 입력해 주세요</div>';
          }

          extraContainer.appendChild(wrap);
        });

        function setExtraSliderValue(eIdx, val) {
          val = Math.min(10, Math.max(0, val));
          extraAnswersMap[eIdx] = String(val);
          var w = document.getElementById('exwrap_' + eIdx);
          var sl = document.getElementById('exsl_' + eIdx);
          var pill = document.getElementById('expill_' + eIdx);
          var hint = document.getElementById('exhint_' + eIdx);
          var info = getScoreLevel(val);
          var pct = val * 10;

          w.classList.add('answered');
          w.classList.remove('has-error');
          clearErr('exerr_' + eIdx);

          sl.value = val;
          sl.style.setProperty('--thumb-color', info.color);
          sl.style.background =
            'linear-gradient(to right, ' + info.color + ' 0%, ' + info.color + ' ' + pct + '%, #dce4e6 ' + pct + '%, #dce4e6 100%)';
          hint.textContent = '선택 완료';
          hint.style.color = info.color;
          pill.className = 'score-pill ' + info.cls;
          pill.textContent = info.label;

          w.querySelectorAll('.tick-btn').forEach(function (b) {
            b.className = 'tick-btn' + (parseInt(b.dataset.val, 10) === val ? ' active ' + info.cls : '');
          });
          updateProgress();
        }

        extraContainer.addEventListener('input', function (e) {
          if (e.target.classList.contains('score-slider')) {
            setExtraSliderValue(parseInt(e.target.dataset.eidx, 10), parseInt(e.target.value, 10));
          } else if (e.target.dataset.eidx !== undefined && e.target.type !== 'radio' && e.target.type !== 'checkbox') {
            var ei = parseInt(e.target.dataset.eidx, 10);
            extraAnswersMap[ei] = e.target.value.trim();
            clearErr('exerr_' + ei);
            updateProgress();
          }
        });

        extraContainer.addEventListener('change', function (e) {
          if (e.target.classList.contains('score-slider')) {
            setExtraSliderValue(parseInt(e.target.dataset.eidx, 10), parseInt(e.target.value, 10));
          } else if (e.target.type === 'radio') {
            var ei = parseInt(e.target.dataset.eidx, 10);
            extraAnswersMap[ei] = e.target.value;
            document.querySelectorAll('input[name="' + e.target.name + '"]').forEach(function (r) {
              r.closest('.choice-tile').classList.toggle('checked', r.checked);
            });
            clearErr('exerr_' + ei);
            updateProgress();
          } else if (e.target.type === 'checkbox') {
            var cei = parseInt(e.target.dataset.eidx, 10);
            var selected = [];
            document.querySelectorAll('input[name="' + e.target.name + '"]').forEach(function (cb) {
              cb.closest('.choice-tile').classList.toggle('checked', cb.checked);
              if (cb.checked) selected.push(cb.value);
            });
            extraAnswersMap[cei] = selected.join(', ');
            if (selected.length > 0) clearErr('exerr_' + cei);
            updateProgress();
          }
        });

        extraContainer.addEventListener('click', function (e) {
          var tick = e.target.closest('.tick-btn');
          if (tick) {
            setExtraSliderValue(parseInt(tick.dataset.eidx, 10), parseInt(tick.dataset.val, 10));
            return;
          }
          if (e.target.classList.contains('score-slider')) {
            setExtraSliderValue(parseInt(e.target.dataset.eidx, 10), parseInt(e.target.value, 10));
            return;
          }
          var s5 = e.target.closest('.scale5-btn');
          if (s5) {
            var ei = parseInt(s5.dataset.eidx, 10);
            var val = s5.dataset.val;
            extraAnswersMap[ei] = val;
            document.getElementById('exwrap_' + ei).querySelectorAll('.scale5-btn').forEach(function (b) {
              b.classList.toggle('selected', b.dataset.val === val);
            });
            clearErr('exerr_' + ei);
            updateProgress();
          }
        });
      }

      function syncTileGroup(name) {
        document.querySelectorAll('input[name="' + name + '"]').forEach(function (inp) {
          var tile = inp.closest('.choice-tile');
          if (tile) tile.classList.toggle('checked', inp.checked);
        });
      }

      // 기본 설문 타일형 라디오 · 체크박스 선택 처리
      document.addEventListener('change', function (e) {
        if ((e.target.type === 'radio' || e.target.type === 'checkbox') && !e.target.dataset.eidx) {
          var name = e.target.name;
          if (name === 'bizExp' && e.target.type === 'checkbox') {
            if (e.target.value === '6' && e.target.checked) {
              document.querySelectorAll('input[name="bizExp"]').forEach(function (inp) {
                if (inp.value !== '6') inp.checked = false;
              });
            } else if (e.target.value !== '6' && e.target.checked) {
              var noneEl = document.querySelector('input[name="bizExp"][value="6"]');
              if (noneEl) noneEl.checked = false;
            }
          }
          syncTileGroup(name);
          if (name === 'gender') clearErr('err-gender');
          if (name === 'bizExp') clearErr('err-bizExp');
          if (name === 'transfer') clearErr('err-transfer');
          if (name === 'satisfied') clearErr('err-satisfied');
          if (name === 'imp_edu' || name === 'imp_facility' || name === 'imp_etc') {
            clearErr('err-improvement');
          }
          updateProgress();
        }
      });

      function updateBizCareerBox() {
        var anyExp = Array.prototype.slice.call(document.querySelectorAll('input[name="bizExp"]:checked')).some(function (inp) {
          return ['1', '2', '3', '4', '5'].indexOf(inp.value) > -1;
        });
        document.getElementById('bizCareerBox').classList.toggle('show', anyExp);
      }

      document.querySelectorAll('input[name="bizExp"]').forEach(function (r) {
        r.addEventListener('change', updateBizCareerBox);
      });

      function updateSatisfiedEtcBox() {
        var etcChecked = !!document.querySelector('input[name="satisfied"][value="기타"]:checked');
        document.getElementById('satisfiedEtcBox').classList.toggle('show', etcChecked);
      }

      document.querySelectorAll('input[name="satisfied"]').forEach(function (r) {
        r.addEventListener('change', updateSatisfiedEtcBox);
      });

      ['imp_edu', 'imp_facility', 'imp_etc'].forEach(function (n) {
        document.querySelectorAll('input[name="' + n + '"]').forEach(function (r) {
          r.addEventListener('change', function () {
            document.getElementById(n + '_box').classList.toggle('show', this.value === '2');
          });
        });
        var txt = document.getElementById(n + '_text');
        if (txt) {
          txt.addEventListener('input', function () {
            clearErr('err-improvement');
            updateProgress();
          });
        }
      });

      // 생년월일(6자리 YYMMDD 또는 8자리 YYYYMMDD) → 만 나이 자동 계산 (만 20~120세)
      function parseBirthAge(raw) {
        var digits = String(raw || '').replace(/\D/g, '');
        if (digits.length !== 6 && digits.length !== 8) return null;

        var today = new Date();
        var nowY = today.getFullYear();
        var nowM = today.getMonth() + 1;
        var nowD = today.getDate();

        var fullYear, mm, dd;
        if (digits.length === 8) {
          fullYear = parseInt(digits.slice(0, 4), 10);
          mm = parseInt(digits.slice(4, 6), 10);
          dd = parseInt(digits.slice(6, 8), 10);
        } else {
          var yy = parseInt(digits.slice(0, 2), 10);
          mm = parseInt(digits.slice(2, 4), 10);
          dd = parseInt(digits.slice(4, 6), 10);
          var cand2000 = 2000 + yy;
          fullYear = cand2000 <= nowY ? cand2000 : 1900 + yy;
        }

        if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
        var checkDate = new Date(fullYear, mm - 1, dd);
        if (
          checkDate.getFullYear() !== fullYear ||
          checkDate.getMonth() !== mm - 1 ||
          checkDate.getDate() !== dd
        ) {
          return null;
        }

        var age = nowY - fullYear;
        if (nowM < mm || (nowM === mm && nowD < dd)) {
          age -= 1;
        }
        if (age < 20 || age > 120) return null;
        return {
          age: age,
          year: fullYear,
          month: String(mm).padStart(2, '0'),
          day: String(dd).padStart(2, '0')
        };
      }

      var birthInput = document.getElementById('birthDate');
      var agePreview = document.getElementById('agePreview');
      if (birthInput) {
        birthInput.addEventListener('input', function () {
          var clean = this.value.replace(/\D/g, '').slice(0, 8);
          if (this.value !== clean) this.value = clean;
          var parsed = parseBirthAge(clean);
          if (parsed) {
            clearErr('err-age');
            if (agePreview) {
              agePreview.textContent =
                '✓ ' +
                parsed.year +
                '년 ' +
                parsed.month +
                '월 ' +
                parsed.day +
                '일생 · 만 ' +
                parsed.age +
                '세로 자동 계산됩니다';
              agePreview.classList.add('show');
            }
          } else if (agePreview) {
            agePreview.classList.remove('show');
          }
          updateProgress();
        });
      }

      function normalizeCareerYear(raw) {
        var digits = String(raw || '').replace(/\D+/g, '').slice(0, 2);
        if (!digits) return '';
        var n = parseInt(digits, 10);
        if (isNaN(n) || n < 0 || n > 99) return '';
        return String(n);
      }

      function normalizeCareerMonth(raw) {
        var digits = String(raw || '').replace(/\D+/g, '').slice(0, 2);
        if (!digits) return '';
        var n = parseInt(digits, 10);
        if (isNaN(n)) return '';
        return String(n);
      }

      function isValidCareerYear(raw) {
        var s = String(raw || '').trim();
        if (!/^\d{1,2}$/.test(s)) return false;
        var n = parseInt(s, 10);
        return n >= 0 && n <= 99;
      }

      function isValidCareerMonth(raw) {
        var s = String(raw || '').trim();
        if (s === '') return true;
        if (!/^\d{1,2}$/.test(s)) return false;
        var n = parseInt(s, 10);
        return n >= 0 && n <= 11;
      }

      function isValidCareerPair(yearRaw, monthRaw) {
        var y = String(yearRaw || '').trim();
        var m = String(monthRaw || '').trim();
        if (y === '' && m === '') return false;
        if (y !== '' && !isValidCareerYear(y)) return false;
        return isValidCareerMonth(m);
      }

      function calcCareerTotalMonths(yearRaw, monthRaw) {
        var y = String(yearRaw || '').trim() === '' ? 0 : (parseInt(yearRaw, 10) || 0);
        var m = String(monthRaw || '').trim() === '' ? 0 : (parseInt(monthRaw, 10) || 0);
        return y * 12 + m;
      }

      ['bizYear', 'bizMonth', 'privYear', 'privMonth'].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        var isMonth = id === 'bizMonth' || id === 'privMonth';
        el.addEventListener('input', function () {
          var cleaned = this.value.replace(/\D+/g, '').slice(0, 2);
          if (this.value !== cleaned) this.value = cleaned;
          if (id === 'bizYear' || id === 'bizMonth') clearErr('err-bizExp');
          if (id === 'privYear' || id === 'privMonth') clearErr('err-privCareer');
          updateProgress();
        });
        el.addEventListener('blur', function () {
          this.value = isMonth ? normalizeCareerMonth(this.value) : normalizeCareerYear(this.value);
          updateProgress();
        });
      });

      var satEtcEl = document.getElementById('satisfiedEtcText');
      if (satEtcEl) {
        satEtcEl.addEventListener('input', function () {
          clearErr('err-satisfied');
          updateProgress();
        });
      }

      // 단계별 유효성 검사
      function validateStep(stepIndex) {
        var panel = panels[stepIndex];
        var stepKey = panel.dataset.stepKey;
        var hasError = false;
        var firstEl = null;

        function markErr(errId, focusId) {
          var el = document.getElementById(errId);
          if (el) el.classList.add('show');
          if (!firstEl) firstEl = document.getElementById(focusId || errId);
          hasError = true;
        }

        if (stepKey === 'basic') {
          if (surveyType === 'general') {
            var cVal = courseSelect.value;
            if (!cVal) {
              markErr('err-courseName', 'courseName');
            } else if (cVal === '기타(직접입력)' && !courseEtcText.value.trim()) {
              markErr('err-courseName', 'courseEtcText');
            }
          }
          if (!eduDateEl.value) markErr('err-eduDate', 'eduDate');
          var birthParsed = parseBirthAge(birthInput ? birthInput.value : '');
          if (!birthParsed) markErr('err-age', 'birthDate');
          if (!document.querySelector('input[name="gender"]:checked')) {
            markErr('err-gender', 'err-gender');
          }
          var bizChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="bizExp"]:checked'));
          var bizMonthEl = document.getElementById('bizMonth');
          var privMonthEl = document.getElementById('privMonth');
          if (bizChecked.length === 0) {
            markErr('err-bizExp', 'err-bizExp');
          } else if (bizChecked.some(function (inp) { return ['1', '2', '3', '4', '5'].indexOf(inp.value) > -1; })) {
            if (!isValidCareerPair(document.getElementById('bizYear').value, bizMonthEl ? bizMonthEl.value : '')) {
              markErr('err-bizExp', 'bizCareerBox');
            }
          }
          if (!isValidCareerPair(document.getElementById('privYear').value, privMonthEl ? privMonthEl.value : '')) {
            markErr('err-privCareer', 'privYear');
          }
        } else if (stepKey === 'transfer') {
          if (!document.querySelector('input[name="transfer"]:checked')) {
            markErr('err-transfer', 'err-transfer');
          }
        } else if (stepKey === 'rating') {
          for (var i = 0; i < ratingQuestions.length; i++) {
            if (ratings[i] === undefined) {
              document.getElementById('rq' + i).classList.add('has-error');
              markErr('err-r' + i, 'rq' + i);
            }
          }
        } else if (stepKey === 'feedback') {
          var satChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="satisfied"]:checked'));
          var satVals = satChecked.map(function (inp) { return inp.value; });
          if (satChecked.length === 0) {
            markErr('err-satisfied', 'err-satisfied');
          } else if (
            satVals.indexOf('기타') > -1 &&
            !document.getElementById('satisfiedEtcText').value.trim()
          ) {
            markErr('err-satisfied', 'satisfiedEtcText');
          }

          var impErr = false;
          ['imp_edu', 'imp_facility', 'imp_etc'].forEach(function (n) {
            var ck = document.querySelector('input[name="' + n + '"]:checked');
            if (!ck) impErr = true;
            else if (ck.value === '2' && !document.getElementById(n + '_text').value.trim()) {
              impErr = true;
            }
          });
          if (impErr) markErr('err-improvement', 'err-improvement');

          extraQuestions.forEach(function (eq, eIdx) {
            if (eq.type === 'section') return;
            if (eq.required !== false && (extraAnswersMap[eIdx] === undefined || extraAnswersMap[eIdx] === '')) {
              var w = document.getElementById('exwrap_' + eIdx);
              if (eq.type === 'slider10' && w) w.classList.add('has-error');
              markErr('exerr_' + eIdx, 'exwrap_' + eIdx);
            }
          });
        }

        if (hasError && firstEl) {
          firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return !hasError;
      }

      function showStep(idx) {
        currentStep = idx;
        panels.forEach(function (p, i) {
          p.classList.toggle('active', i === idx);
        });
        stepPills.forEach(function (pill, i) {
          pill.classList.toggle('active', i === idx);
          pill.classList.toggle('done', i < idx);
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        updateProgress();
      }

      document.querySelectorAll('[data-action="next"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (validateStep(currentStep)) {
            showStep(Math.min(panels.length - 1, currentStep + 1));
          }
        });
      });

      document.querySelectorAll('[data-action="prev"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          showStep(Math.max(0, currentStep - 1));
        });
      });

      stepPills.forEach(function (pill, idx) {
        pill.addEventListener('click', function () {
          if (idx <= currentStep) {
            showStep(idx);
          } else if (idx === currentStep + 1 && validateStep(currentStep)) {
            showStep(idx);
          }
        });
      });

      function updateProgress() {
        var fill = document.getElementById('progressFill');
        if (!fill) return;
        var reqExtraCount = extraQuestions.filter(function (eq) {
          return eq.type !== 'section' && eq.required !== false;
        }).length;
        var total = 9 + ratingQuestions.length + reqExtraCount;
        var done = 0;

        if (eduDateEl.value) done++;
        if (surveyType === 'general') {
          total++;
          var cVal = courseSelect ? courseSelect.value : '';
          if (cVal && (cVal !== '기타(직접입력)' || (courseEtcText && courseEtcText.value.trim()))) {
            done++;
          }
        } else if (surveyType === 'taxi') {
          total++;
          if (document.querySelector('input[name="transfer"]:checked')) done++;
        }

        if (parseBirthAge(birthInput ? birthInput.value : '')) done++;
        if (document.querySelector('input[name="gender"]:checked')) done++;

        var bizChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="bizExp"]:checked'));
        var bizMonthEl = document.getElementById('bizMonth');
        var privMonthEl = document.getElementById('privMonth');
        if (bizChecked.length > 0) {
          if (bizChecked.some(function (inp) { return ['1', '2', '3', '4', '5'].indexOf(inp.value) > -1; })) {
            if (isValidCareerPair(document.getElementById('bizYear').value, bizMonthEl ? bizMonthEl.value : '')) {
              done++;
            }
          } else {
            done++;
          }
        }
        if (isValidCareerPair(document.getElementById('privYear').value, privMonthEl ? privMonthEl.value : '')) {
          done++;
        }

        for (var i = 0; i < ratingQuestions.length; i++) {
          if (ratings[i] !== undefined) done++;
        }

        var satChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="satisfied"]:checked'));
        if (satChecked.length > 0) {
          var satHasEtc = satChecked.some(function (inp) { return inp.value === '기타'; });
          if (!satHasEtc || document.getElementById('satisfiedEtcText').value.trim()) {
            done++;
          }
        }

        ['imp_edu', 'imp_facility', 'imp_etc'].forEach(function (n) {
          var ck = document.querySelector('input[name="' + n + '"]:checked');
          if (ck && (ck.value === '1' || document.getElementById(n + '_text').value.trim())) {
            done++;
          }
        });

        extraQuestions.forEach(function (eq, eIdx) {
          if (eq.type !== 'section' && eq.required !== false && extraAnswersMap[eIdx] !== undefined && extraAnswersMap[eIdx] !== '') {
            done++;
          }
        });

        var pct = Math.min(100, Math.round((done / total) * 100));
        fill.style.width = pct + '%';
      }

      // 최종 제출 처리
      document.getElementById('submitBtn').addEventListener('click', function () {
        var statusBox = document.getElementById('statusBox');
        statusBox.className = 'status-box';
        statusBox.style.display = 'none';

        for (var s = 0; s < panels.length; s++) {
          if (!validateStep(s)) {
            showStep(s);
            statusBox.className = 'status-box error';
            statusBox.style.display = 'block';
            statusBox.textContent = '❌ 아직 입력하지 않은 필수 항목이 있습니다. 확인해 주세요.';
            return;
          }
        }

        var resolvedCourse = '개인택시양수';
        if (surveyType === 'bus') {
          resolvedCourse = '버스양성과정';
        } else if (surveyType === 'general') {
          resolvedCourse =
            courseSelect.value === '기타(직접입력)'
              ? courseEtcText.value.trim()
              : courseSelect.value;
        }

        var bizChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="bizExp"]:checked'));
        var bizExpVals = bizChecked.map(function (inp) { return inp.value; });
        var hasBiz = bizExpVals.some(function (v) { return ['1', '2', '3', '4', '5'].indexOf(v) > -1; });
        var bizMonthEl = document.getElementById('bizMonth');
        var privMonthEl = document.getElementById('privMonth');
        var bizMonths = hasBiz
          ? calcCareerTotalMonths(document.getElementById('bizYear').value, bizMonthEl ? bizMonthEl.value : '')
          : '';
        var privMonths = calcCareerTotalMonths(document.getElementById('privYear').value, privMonthEl ? privMonthEl.value : '');
        var birthInfo = parseBirthAge(birthInput ? birthInput.value : '');
        var calculatedAge = birthInfo ? birthInfo.age : '';
        var transferCk = document.querySelector('input[name="transfer"]:checked');
        var satChecked = Array.prototype.slice.call(document.querySelectorAll('input[name="satisfied"]:checked'));
        var etcValTxt = document.getElementById('satisfiedEtcText').value.trim();
        var satText = '';
        if (satChecked.length === 1 && satChecked[0].value === '기타') {
          satText = etcValTxt;
        } else {
          satText = satChecked.map(function (inp) {
            return inp.value === '기타' ? ('기타(' + etcValTxt + ')') : inp.value;
          }).join(', ');
        }
        var iEdu = document.querySelector('input[name="imp_edu"]:checked').value;
        var iFac = document.querySelector('input[name="imp_facility"]:checked').value;
        var iEtc = document.querySelector('input[name="imp_etc"]:checked').value;

        var cohortVal = cohortEl ? normalizePositiveIntStr(cohortEl.value) : '';
        var shoutoutAuthorEl = document.getElementById('shoutoutAuthor');
        var shoutoutAuthorVal = shoutoutAuthorEl ? shoutoutAuthorEl.value.trim().slice(0, 20) : '';
        var shoutoutTextEl = document.getElementById('shoutoutText');

        var extraAnswers = [];
        for (var rIdx = 10; rIdx < ratingQuestions.length; rIdx++) {
          extraAnswers.push({
            label: ratingQuestions[rIdx],
            shortLabel: '추가만족' + (rIdx + 1),
            type: 'slider10',
            value: ratings[rIdx] !== undefined ? ratings[rIdx] : ''
          });
        }
        extraQuestions.forEach(function (eq, eIdx) {
          if (eq.type === 'section') return;
          extraAnswers.push({
            label: eq.label,
            shortLabel: eq.shortLabel || '',
            type: eq.type,
            value: extraAnswersMap[eIdx] !== undefined ? String(extraAnswersMap[eIdx]) : ''
          });
        });

        if (!activeSubmissionId) {
          activeSubmissionId = createSubmissionId();
        }

        var payload = {
          submissionId: activeSubmissionId,
          surveyType: surveyType,
          centerName: config.CENTER_NAME || '화성교통안전체험교육센터',
          courseName: resolvedCourse,
          eduDate: eduDateEl.value,
          cohort: cohortVal,
          age: String(calculatedAge),
          gender: document.querySelector('input[name="gender"]:checked').value,
          bizExp: bizExpVals.join(','),
          bizMonths: String(bizMonths),
          privMonths: String(privMonths),
          transfer: transferCk ? transferCk.value : '',
          r1: ratings[0] !== undefined ? ratings[0] : '',
          r2: ratings[1] !== undefined ? ratings[1] : '',
          r3: ratings[2] !== undefined ? ratings[2] : '',
          r4: ratings[3] !== undefined ? ratings[3] : '',
          r5: ratings[4] !== undefined ? ratings[4] : '',
          r6: ratings[5] !== undefined ? ratings[5] : '',
          r7: ratings[6] !== undefined ? ratings[6] : '',
          r8: ratings[7] !== undefined ? ratings[7] : '',
          r9: ratings[8] !== undefined ? ratings[8] : '',
          r10: ratings[9] !== undefined ? ratings[9] : '',
          satisfiedText: satText,
          imp_edu_yn: iEdu,
          imp_edu_text: iEdu === '2' ? document.getElementById('imp_edu_text').value.trim() : '',
          imp_facility_yn: iFac,
          imp_facility_text:
            iFac === '2' ? document.getElementById('imp_facility_text').value.trim() : '',
          imp_etc_yn: iEtc,
          imp_etc_text: iEtc === '2' ? document.getElementById('imp_etc_text').value.trim() : '',
          includeShoutout: includeShoutout,
          shoutoutAuthor: includeShoutout ? shoutoutAuthorVal : '',
          shoutout: includeShoutout && shoutoutTextEl ? shoutoutTextEl.value.trim() : '',
          extraAnswers: extraAnswers
        };

        if (!isConfigured(sheetUrl)) {
          showCompleteScreen(payload, { isDemo: true });
          return;
        }

        var btn = document.getElementById('submitBtn');
        btn.disabled = true;
        btn.textContent = '구글 시트로 전송 중...';
        statusBox.className = 'status-box';
        statusBox.style.display = 'block';
        statusBox.textContent = '⏳ 응답을 안전하게 저장하고 있습니다...';

        fetch(sheetUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          })
          .then(function (data) {
            if (data && data.ok) {
              showCompleteScreen(payload, {
                isDemo: false,
                verified: true,
                sheet: data.sheet,
                row: data.row
              });
            } else {
              throw new Error((data && data.error) || '저장 오류');
            }
          })
          .catch(function () {
            if (!navigator.onLine) {
              btn.disabled = false;
              btn.textContent = '다시 제출하기';
              statusBox.className = 'status-box error';
              statusBox.textContent =
                '❌ 인터넷 연결이 끊겨 있습니다. 데이터/와이파이를 확인한 뒤 다시 눌러주세요.';
              return;
            }
            fetch(sheetUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify(payload)
            })
              .then(function () {
                showCompleteScreen(payload, { isDemo: false, verified: false });
              })
              .catch(function () {
                btn.disabled = false;
                btn.textContent = '다시 제출하기';
                statusBox.className = 'status-box error';
                statusBox.textContent =
                  '❌ 전송 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
              });
          });
      });

      function showCompleteScreen(payload, info) {
        document.getElementById('surveyForm').style.display = 'none';
        var stepper = document.getElementById('stepperBar');
        if (stepper) stepper.style.display = 'none';

        var complete = document.getElementById('completeScreen');
        complete.classList.add('show');

        var meta = document.getElementById('completeMeta');
        if (meta) {
          var nowStr = new Date().toLocaleString('ko-KR');
          var badge = info.isDemo
            ? '⚠️ 테스트 모드 (config.js에 구글 시트 URL 미연결)'
            : info.verified && info.sheet
            ? '✅ 구글 시트 저장 확인 (' + info.sheet + ' #' + info.row + '행)'
            : '✅ 설문 응답 전송 완료';
          meta.innerHTML =
            '<strong>' +
            badge +
            '</strong><br>' +
            escapeHtml(payload.courseName) +
            (payload.cohort ? ' (' + escapeHtml(payload.cohort) + '기)' : '') +
            ' · 수료일 ' +
            payload.eduDate +
            '<br>제출시각 ' +
            nowStr;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      updateRatingCounter();
      showStep(0);
    }
  };
})();
