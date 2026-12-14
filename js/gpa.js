/**
 * StudyFlow - GPA Module
 * Comprehensive semester and cumulative GPA calculation, component tracking, and what-if analysis.
 */

const Gpa = (function() {
  'use strict';

  let elements = {};
  let selectedSemester = 'all'; // 'all' or semester string
  let includeProjected = false;
  let expandedCourseIds = new Set();
  const EXPANDED_STORAGE_KEY = 'studyflow_gpa_expanded';

  function loadExpandedState() {
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(EXPANDED_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            expandedCourseIds = new Set(parsed);
          }
        }
      }
    } catch (e) {
      // Guarded against sessionStorage restrictions
    }
  }

  function saveExpandedState() {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(Array.from(expandedCourseIds)));
      }
    } catch (e) {
      // Guarded against sessionStorage restrictions
    }
  }

  function initElements() {
    elements = {
      cgpaStatValue: document.getElementById('cgpa-stat-value'),
      cgpaStatStanding: document.getElementById('cgpa-stat-standing'),
      semesterGpaStatValue: document.getElementById('semester-gpa-stat-value'),
      semesterGpaStatLabel: document.getElementById('semester-gpa-stat-label'),
      creditsStatValue: document.getElementById('credits-stat-value'),
      coursesCountLabel: document.getElementById('courses-count-label'),
      standingLetterValue: document.getElementById('standing-letter-value'),
      standingLabelDesc: document.getElementById('standing-label-desc'),
      toggleProjectedBtn: document.getElementById('toggle-projected-btn'),
      toggleProjectedDot: document.getElementById('toggle-projected-dot'),
      editTargetGpaBtn: document.getElementById('edit-target-gpa-btn'),
      targetGpaBadge: document.getElementById('target-gpa-badge'),
      targetGpaProgressText: document.getElementById('target-gpa-progress-text'),
      targetGpaProgressFill: document.getElementById('target-gpa-progress-fill'),
      semesterTabsContainer: document.getElementById('semester-tabs-container'),
      toggleAllCoursesBtn: document.getElementById('toggle-all-courses-btn'),
      coursesListContainer: document.getElementById('courses-list-container'),
      addCourseBtn: document.getElementById('add-course-btn'),
      gpaScaleSelect: document.getElementById('gpa-scale-select'),
      scaleRefCard: document.getElementById('grading-scale-ref-card'),
      scaleRefToggle: document.getElementById('grading-scale-ref-toggle'),
      scaleRefBody: document.getElementById('grading-scale-ref-body'),
      scaleRefChevron: document.getElementById('grading-scale-ref-chevron'),
      scaleRefTitle: document.getElementById('grading-scale-ref-title'),
      scaleRefTableContainer: document.getElementById('grading-scale-ref-table-container')
    };
  }

  function getActiveScaleId() {
    if (Storage.getGpaScale) return Storage.getGpaScale();
    return GpaUtils.DEFAULT_SCALE_ID;
  }

  function populateGlobalScaleSelect() {
    if (!elements.gpaScaleSelect) return;
    const activeScaleId = getActiveScaleId();
    const ids = GpaUtils.SCALE_IDS || Object.keys(GpaUtils.GRADING_SCALES);
    elements.gpaScaleSelect.innerHTML = ids.map(id => {
      const meta = GpaUtils.getScaleMeta(id);
      return `<option value="${App.escapeHtml(id)}"${id === activeScaleId ? ' selected' : ''}>${App.escapeHtml(meta.name)}</option>`;
    }).join('');
    elements.gpaScaleSelect.value = activeScaleId;
  }

  function renderScaleReferenceCard() {
    if (!elements.scaleRefTableContainer) return;
    const activeScaleId = getActiveScaleId();
    const meta = GpaUtils.getScaleMeta(activeScaleId);
    const rows = meta.rows || [];

    if (elements.scaleRefTitle) {
      elements.scaleRefTitle.textContent = `Grading scale (${meta.name})`;
    }

    const tableRows = rows.map((row, idx) => {
      const upper = idx === 0 ? 100 : (rows[idx - 1].min - 1);
      const rangeStr = row.min === upper ? `${row.min}` : `${row.min}–${upper}`;
      const isFx = row.letter === 'Fx' && row.fail;
      return `
        <tr class="border-t border-glass-border-subtle ${row.fail ? 'text-error' : 'text-text-primary'}">
          <td class="py-1.5 pr-2 font-mono-timer text-body-sm">${App.escapeHtml(rangeStr)}</td>
          <td class="py-1.5 px-2 font-label-sm font-semibold">${App.escapeHtml(row.letter)}${isFx ? ' <span class="text-[10px] font-normal text-error/80">(retake final)</span>' : ''}</td>
          <td class="py-1.5 pl-2 font-mono-timer text-body-sm text-right">${row.gp.toFixed(2)}</td>
        </tr>
      `;
    }).join('');

    elements.scaleRefTableContainer.innerHTML = `
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="text-text-secondary font-label-sm text-[11px] uppercase tracking-wider">
            <th class="pb-1.5 pr-2 font-semibold">Marks</th>
            <th class="pb-1.5 px-2 font-semibold">Letter</th>
            <th class="pb-1.5 pl-2 font-semibold text-right">Grade Point</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows}
        </tbody>
      </table>
    `;
  }

  function getAvailableSemesters(courses) {
    const list = [];
    if (!Array.isArray(courses)) return list;
    courses.forEach(c => {
      const s = (c.semester && typeof c.semester === 'string' && c.semester.trim()) ? c.semester.trim() : 'Unassigned';
      if (!list.includes(s)) list.push(s);
    });
    return list;
  }

  function renderSemesterTabs() {
    if (!elements.semesterTabsContainer) return;
    const courses = Storage.getCourses ? Storage.getCourses() : [];
    const semesters = getAvailableSemesters(courses);

    if (selectedSemester !== 'all' && !semesters.includes(selectedSemester) && semesters.length > 0) {
      selectedSemester = semesters[0];
    } else if (semesters.length === 0) {
      selectedSemester = 'all';
    }

    const tabs = [{ id: 'all', label: 'All Semesters' }, ...semesters.map(s => ({ id: s, label: s }))];

    elements.semesterTabsContainer.innerHTML = tabs.map(tab => {
      const isActive = selectedSemester === tab.id;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${isActive}"
          data-semester="${App.escapeHtml(tab.id)}"
          class="semester-tab px-3.5 py-1.5 rounded-full font-label-md text-label-md whitespace-nowrap transition-all flex-shrink-0 ${
            isActive
              ? 'bg-primary-container text-surface-base font-semibold shadow-sm'
              : 'bg-surface-glass text-text-secondary hover:text-text-primary hover:bg-surface-container-high'
          }">
          ${App.escapeHtml(tab.label)}
        </button>
      `;
    }).join('');

    const tabButtons = elements.semesterTabsContainer.querySelectorAll('.semester-tab');
    tabButtons.forEach((btn, index) => {
      btn.addEventListener('click', () => {
        selectedSemester = btn.getAttribute('data-semester');
        render();
      });

      // Keyboard accessibility (Left/Right arrows)
      btn.addEventListener('keydown', (e) => {
        let targetIndex = null;
        if (e.key === 'ArrowRight') {
          targetIndex = (index + 1) % tabButtons.length;
        } else if (e.key === 'ArrowLeft') {
          targetIndex = (index - 1 + tabButtons.length) % tabButtons.length;
        }
        if (targetIndex !== null) {
          e.preventDefault();
          tabButtons[targetIndex].focus();
          tabButtons[targetIndex].click();
        }
      });
    });
  }

  function renderSummary() {
    const courses = Storage.getCourses ? Storage.getCourses() : [];
    const goals = Storage.getGoals ? Storage.getGoals() : {};
    const defaultScaleId = getActiveScaleId();
    const scaleMeta = GpaUtils.getScaleMeta(defaultScaleId);
    const maxGp = Number.isFinite(scaleMeta.maxGp) ? scaleMeta.maxGp : 4;
    const defaultTarget = Math.min(maxGp, 3.5);
    const targetGpa = Number.isFinite(Number(goals.target_gpa)) ? Number(goals.target_gpa) : defaultTarget;

    // Cumulative GPA
    const cgpaResult = GpaUtils.cgpa(courses, { includeProjected, defaultScaleId });
    const cgpaVal = cgpaResult.gpa;
    const cgpaGrade = GpaUtils.gpaToGrade(cgpaVal, defaultScaleId);

    if (elements.cgpaStatValue) {
      elements.cgpaStatValue.textContent = cgpaResult.totalCredits > 0 ? cgpaVal.toFixed(2) : '0.00';
    }
    if (elements.cgpaStatStanding) {
      elements.cgpaStatStanding.textContent = cgpaResult.totalCredits > 0
        ? `Standing: ${cgpaGrade.letter} (${cgpaGrade.label})`
        : 'Standing: N/A';
    }
    if (elements.creditsStatValue) {
      elements.creditsStatValue.textContent = cgpaResult.totalCredits;
    }
    if (elements.coursesCountLabel) {
      elements.coursesCountLabel.textContent = `${cgpaResult.countedCourses} courses counted`;
    }
    if (elements.standingLetterValue) {
      elements.standingLetterValue.textContent = cgpaResult.totalCredits > 0 ? cgpaGrade.letter : 'N/A';
    }
    if (elements.standingLabelDesc) {
      elements.standingLabelDesc.textContent = cgpaResult.totalCredits > 0 ? cgpaGrade.label : 'Cumulative tier';
    }

    // Active/Selected Semester GPA
    const semesters = getAvailableSemesters(courses);
    let activeSemLabel = selectedSemester !== 'all' ? selectedSemester : (semesters[0] || 'Active semester');
    let semCourses = courses;
    if (selectedSemester !== 'all') {
      semCourses = courses.filter(c => (c.semester || 'Unassigned') === selectedSemester);
    } else if (semesters.length > 0) {
      semCourses = courses.filter(c => (c.semester || 'Unassigned') === semesters[0]);
    }

    const semResult = GpaUtils.semesterGpa(semCourses, { includeProjected, defaultScaleId });
    if (elements.semesterGpaStatValue) {
      elements.semesterGpaStatValue.textContent = semResult.totalCredits > 0 ? semResult.gpa.toFixed(2) : '0.00';
    }
    if (elements.semesterGpaStatLabel) {
      elements.semesterGpaStatLabel.textContent = App.escapeHtml(activeSemLabel);
    }

    // Target CGPA Progress
    if (elements.targetGpaBadge) {
      elements.targetGpaBadge.textContent = targetGpa.toFixed(2);
    }
    if (elements.targetGpaProgressText) {
      elements.targetGpaProgressText.textContent = `${cgpaVal.toFixed(2)} / ${targetGpa.toFixed(2)}`;
    }
    if (elements.targetGpaProgressFill) {
      const pct = targetGpa > 0 ? Math.min(100, Math.max(0, (cgpaVal / targetGpa) * 100)) : 0;
      elements.targetGpaProgressFill.style.width = `${pct}%`;
    }
  }

  function isCourseExpanded(courseId) {
    return expandedCourseIds.has(courseId);
  }

  function setCourseExpanded(courseId, expanded) {
    if (expanded) {
      expandedCourseIds.add(courseId);
    } else {
      expandedCourseIds.delete(courseId);
    }
    saveExpandedState();
    updateToggleAllBtn();
  }

  function getCourseCardGradeHtml(status) {
    const isNotGraded = status.gradedMax === 0;
    if (isNotGraded) {
      return `
        <div class="flex items-baseline gap-1">
          <span class="font-display-lg text-[22px] font-bold text-text-muted leading-none">--</span>
        </div>
        <span class="font-label-sm text-[10px] text-text-muted">
          Tap to enter scores
        </span>
      `;
    }
    const isFx = status.grade.letter === 'Fx' && status.grade.fail;
    return `
      <div class="flex items-baseline gap-1">
        <span class="font-display-lg text-[22px] font-bold ${status.grade.fail ? 'text-error' : 'text-text-primary'} leading-none">${App.escapeHtml(status.grade.letter)}</span>
        <span class="font-label-sm text-[12px] text-text-secondary">(${status.grade.gp.toFixed(2)})</span>
      </div>
      ${isFx ? '<span class="px-1.5 py-0.5 mt-0.5 text-[10px] font-label-sm rounded-full bg-error/15 text-error border border-error/30 font-semibold whitespace-nowrap">Fx - retake final</span>' : ''}
      <span class="font-label-sm text-[10px] ${status.grade.isProjected ? 'text-text-muted' : 'text-primary-container'}">
        ${status.grade.isProjected ? 'Projected' : 'Complete'}
      </span>
    `;
  }

  function getCourseSummaryText(status) {
    if (status.gradedMax === 0) {
      return 'Graded 0/100';
    }
    return `Earned <strong class="text-text-primary">${Math.round(status.earned * 10) / 10}</strong> / graded ${status.gradedMax}`;
  }

  function getCourseToggleAriaLabel(courseName, isExpanded, status) {
    const isNotGraded = status.gradedMax === 0;
    if (isNotGraded) {
      return `${courseName}, ${isExpanded ? 'expanded' : 'collapsed'}. Tap to enter scores`;
    }
    return `${courseName}, ${isExpanded ? 'expanded' : 'collapsed'}. ${isExpanded ? 'Tap to collapse' : 'Tap to expand'}`;
  }

  function renderWhatDoINeedHtml(course, status, targetGpa, defaultScaleId) {
    const isComplete = status.isComplete || course.finalized;
    if (isComplete || status.ungradedMax <= 0) {
      return '';
    }

    const effectiveScaleId = status.scaleId || GpaUtils.getEffectiveScaleId(course, defaultScaleId);
    const scaleRows = GpaUtils.getScaleRows(effectiveScaleId);
    const targetMarks = scaleRows
      .filter(row => row.gp > 0)
      .map(row => ({
        label: `${row.letter} (${row.gp.toFixed(2)})`,
        mark: row.min,
        letter: row.letter,
        gp: row.gp
      }));
    const targetRow = GpaUtils.getTargetRow(targetGpa, effectiveScaleId);

    return `
      <div class="mt-3 pt-3 border-t border-glass-border">
        <div class="flex items-center justify-between mb-2">
          <span class="font-label-sm text-[11px] font-semibold text-text-primary uppercase tracking-wider">What Do I Need?</span>
          <span class="font-label-sm text-[11px] text-text-secondary">${status.ungradedMax} pts remaining</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          ${targetMarks.map(tm => {
            const req = GpaUtils.requiredOnRemaining(course, tm.mark, defaultScaleId);
            const isTargetMatch = Boolean(targetRow && tm.letter === targetRow.letter && tm.mark === targetRow.min);
            let text = '';
            let bgClass = 'bg-surface-container-lowest/60 text-text-secondary';
            if (req.status === 'secured') {
              text = 'Secured';
              bgClass = 'bg-primary-container/20 text-primary-container font-semibold';
            } else if (req.status === 'unreachable') {
              text = 'Not reachable';
              bgClass = 'bg-surface-container-lowest/40 text-text-muted';
            } else {
              text = `${req.pointsNeeded} pts (${req.percentNeeded}%)`;
              if (isTargetMatch) {
                bgClass = 'bg-primary-container/15 text-primary-container border border-primary-container/40 font-semibold';
              }
            }
            return `
              <div class="p-1.5 rounded-lg ${bgClass} flex flex-col text-center">
                <span class="font-label-sm text-[10px] uppercase">${App.escapeHtml(tm.label)}</span>
                <span class="font-label-sm text-label-sm mt-0.5 truncate">${App.escapeHtml(text)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function setCardExpandedDom(card, isExpanded, courseId) {
    card.setAttribute('data-expanded', String(isExpanded));
    const toggleEl = card.querySelector('.course-card-toggle');
    const collapsible = card.querySelector('.course-card-collapsible');
    const chevron = card.querySelector('.course-card-chevron');

    const courses = Storage.getCourses ? Storage.getCourses() : [];
    const course = courses.find(c => c.id === courseId);
    if (course && toggleEl) {
      const status = GpaUtils.courseStatus(course, getActiveScaleId());
      toggleEl.setAttribute('aria-expanded', String(isExpanded));
      toggleEl.setAttribute('aria-label', getCourseToggleAriaLabel(course.name, isExpanded, status));
    }

    if (collapsible) {
      if (isExpanded) {
        collapsible.removeAttribute('inert');
        collapsible.setAttribute('aria-hidden', 'false');
      } else {
        collapsible.setAttribute('inert', '');
        collapsible.setAttribute('aria-hidden', 'true');
      }
    }

    if (chevron) {
      chevron.style.transform = isExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
    }
  }

  function toggleCourse(courseId) {
    const card = elements.coursesListContainer ? elements.coursesListContainer.querySelector(`.course-card[data-course-id="${courseId}"]`) : null;
    const isCurrentlyExpanded = expandedCourseIds.has(courseId);
    const willBeExpanded = !isCurrentlyExpanded;

    if (willBeExpanded) {
      expandedCourseIds.add(courseId);
    } else {
      expandedCourseIds.delete(courseId);
    }
    saveExpandedState();
    updateToggleAllBtn();

    if (card) {
      setCardExpandedDom(card, willBeExpanded, courseId);
    }
  }

  function updateToggleAllBtn() {
    if (!elements.toggleAllCoursesBtn) return;
    const courses = Storage.getCourses ? Storage.getCourses() : [];
    let displayCourses = courses;
    if (selectedSemester !== 'all') {
      displayCourses = courses.filter(c => (c.semester || 'Unassigned') === selectedSemester);
    }

    if (displayCourses.length === 0) {
      elements.toggleAllCoursesBtn.style.display = 'none';
      return;
    }

    elements.toggleAllCoursesBtn.style.display = '';
    const allExpanded = displayCourses.every(c => expandedCourseIds.has(c.id));
    if (allExpanded) {
      elements.toggleAllCoursesBtn.textContent = 'Collapse all';
      elements.toggleAllCoursesBtn.setAttribute('aria-label', 'Collapse all courses');
    } else {
      elements.toggleAllCoursesBtn.textContent = 'Expand all';
      elements.toggleAllCoursesBtn.setAttribute('aria-label', 'Expand all courses');
    }
  }

  function updateCourseCardInPlace(courseId) {
    const card = elements.coursesListContainer ? elements.coursesListContainer.querySelector(`.course-card[data-course-id="${courseId}"]`) : null;
    if (!card) {
      render();
      return;
    }

    const courses = Storage.getCourses ? Storage.getCourses() : [];
    const course = courses.find(c => c.id === courseId);
    if (!course) {
      render();
      return;
    }

    const defaultScaleId = getActiveScaleId();
    const status = GpaUtils.courseStatus(course, defaultScaleId);
    const goals = Storage.getGoals ? Storage.getGoals() : {};
    const targetGpa = Number.isFinite(Number(goals.target_gpa)) ? Number(goals.target_gpa) : 3.50;
    const progressPct = Math.min(100, Math.round(status.currentMark));
    const isExpanded = expandedCourseIds.has(courseId);

    // Update Grade Badge
    const gradeBadge = card.querySelector('.course-card-grade-badge');
    if (gradeBadge) {
      gradeBadge.innerHTML = getCourseCardGradeHtml(status);
    }

    // Update Summary line text and progress bar
    const earnedText = card.querySelector('.course-card-earned-text');
    if (earnedText) {
      earnedText.innerHTML = getCourseSummaryText(status);
    }
    const gradedText = card.querySelector('.course-card-graded-text');
    if (gradedText) {
      gradedText.textContent = `Graded: ${status.gradedMax}/100`;
    }
    const progressBar = card.querySelector('.course-card-progress-bar');
    if (progressBar) {
      progressBar.style.width = `${progressPct}%`;
    }

    // Update What-If section
    const whatIfSlot = card.querySelector('.course-what-if-slot');
    if (whatIfSlot) {
      whatIfSlot.innerHTML = renderWhatDoINeedHtml(course, status, targetGpa, defaultScaleId);
    }

    // Update Toggle aria-label
    const toggleEl = card.querySelector('.course-card-toggle');
    if (toggleEl) {
      toggleEl.setAttribute('aria-label', getCourseToggleAriaLabel(course.name, isExpanded, status));
    }
  }

  function renderCoursesList() {
    if (!elements.coursesListContainer) return;
    const courses = Storage.getCourses ? Storage.getCourses() : [];

    let displayCourses = courses;
    if (selectedSemester !== 'all') {
      displayCourses = courses.filter(c => (c.semester || 'Unassigned') === selectedSemester);
    }

    updateToggleAllBtn();

    if (displayCourses.length === 0) {
      elements.coursesListContainer.innerHTML = App.createEmptyStateHtml({
        icon: 'school',
        title: 'No courses found',
        text: selectedSemester === 'all'
          ? 'Add your first university course to start tracking grades, GPA, and what-if targets.'
          : `No courses recorded for semester "${App.escapeHtml(selectedSemester)}".`,
        actionText: '+ Add Course',
        actionId: 'empty-add-course-btn'
      });
      const emptyBtn = elements.coursesListContainer.querySelector('#empty-add-course-btn');
      if (emptyBtn) {
        emptyBtn.onclick = () => openCourseModal(null);
      }
      return;
    }

    const goals = Storage.getGoals ? Storage.getGoals() : {};
    const defaultScaleId = getActiveScaleId();
    const targetGpa = Number.isFinite(Number(goals.target_gpa)) ? Number(goals.target_gpa) : 3.50;

    // Calculate semester focus hours cutoff (e.g. past 120 days or all)
    const semesterCutoff = new Date();
    semesterCutoff.setDate(semesterCutoff.getDate() - 120);
    const semesterCutoffIso = semesterCutoff.toISOString().slice(0, 10);

    elements.coursesListContainer.innerHTML = displayCourses.map(course => {
      const status = GpaUtils.courseStatus(course, defaultScaleId);
      const components = Array.isArray(course.components) ? course.components : [];

      let focusHours = 0;
      const courseKey = course.name || course.subject;
      if (courseKey && Storage.getFocusMinutesBySubject) {
        const mins = Storage.getFocusMinutesBySubject(semesterCutoffIso, courseKey);
        focusHours = (mins / 60).toFixed(1);
      }
      const courseColor = course.color || '#2563EB';
      const isExpanded = expandedCourseIds.has(course.id);
      const progressPct = Math.min(100, Math.round(status.currentMark));
      const whatDoINeedHtml = renderWhatDoINeedHtml(course, status, targetGpa, defaultScaleId);

      return `
        <div class="w-full bg-surface-glass backdrop-blur-xl rounded-lg p-space-md shadow-sm border border-glass-border flex flex-col gap-3 transition-all course-card" data-course-id="${App.escapeHtml(course.id)}" data-expanded="${isExpanded}">
          <!-- Header & Summary Clickable Toggle Area -->
          <div
            role="button"
            tabindex="0"
            aria-expanded="${isExpanded}"
            aria-controls="course-details-${App.escapeHtml(course.id)}"
            aria-label="${App.escapeHtml(getCourseToggleAriaLabel(course.name, isExpanded, status))}"
            class="course-card-toggle flex flex-col gap-3 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-container rounded-lg"
            data-course-id="${App.escapeHtml(course.id)}"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex flex-col min-w-0">
                <div class="flex items-center gap-2">
                  <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${App.escapeHtml(courseColor)};"></span>
                  <h3 class="font-headline-sm text-headline-sm font-bold text-text-primary hover:text-primary-container transition-colors truncate">
                    ${App.escapeHtml(course.name)}
                  </h3>
                  ${course.finalized ? '<span class="px-2 py-0.5 text-[10px] font-label-sm rounded-full bg-primary-container/20 text-primary-container font-semibold">Finalized</span>' : ''}
                </div>
                <div class="flex items-center gap-2 mt-0.5 text-text-secondary font-label-sm text-[11px] flex-wrap">
                  <span>${course.creditHours} credits</span>
                  <span>·</span>
                  <span>${App.escapeHtml(course.semester || 'Unassigned')}</span>
                  <span>·</span>
                  <span class="text-primary-container">${focusHours}h focus</span>
                  ${course.targetHours ? `<span>·</span><span>${course.targetHours}h target</span>` : ''}
                </div>
              </div>

              <!-- Grade Badge, Edit Button, Chevron -->
              <div class="flex items-center gap-2 shrink-0">
                <div class="flex flex-col items-end course-card-grade-badge">
                  ${getCourseCardGradeHtml(status)}
                </div>
                <button
                  type="button"
                  aria-label="Edit course ${App.escapeHtml(course.name)}"
                  class="w-8 h-8 rounded-full bg-surface-container-high/80 hover:bg-surface-bright flex items-center justify-center text-text-secondary hover:text-text-primary transition-all edit-course-btn"
                  data-course-id="${App.escapeHtml(course.id)}"
                >
                  <span class="material-symbols-outlined text-[16px]">edit</span>
                </button>
                <span
                  class="material-symbols-outlined text-[20px] text-text-secondary transition-transform duration-200 course-card-chevron"
                  style="transform: ${isExpanded ? 'rotate(180deg)' : 'rotate(0deg)'};"
                  aria-hidden="true"
                >expand_more</span>
              </div>
            </div>

            <!-- Graded Progress Bar (Compact summary line) -->
            <div class="flex flex-col gap-1 course-card-summary">
              <div class="flex items-center justify-between font-label-sm text-[11px] text-text-secondary">
                <span class="course-card-earned-text">${getCourseSummaryText(status)}</span>
                <span class="course-card-graded-text">Graded: ${status.gradedMax}/100</span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                <div class="h-full bg-primary-container rounded-full transition-all duration-300 course-card-progress-bar" style="width: ${progressPct}%;"></div>
              </div>
            </div>
          </div>

          <!-- Collapsible Body (Assessment Components + What Do I Need) -->
          <div
            class="course-card-collapsible"
            id="course-details-${App.escapeHtml(course.id)}"
            ${!isExpanded ? 'inert aria-hidden="true"' : 'aria-hidden="false"'}
          >
            <div class="course-card-collapsible-inner flex flex-col gap-3">
              <!-- Components Scores Input Row -->
              <div class="flex flex-col gap-1.5 pt-2 border-t border-glass-border">
                <span class="font-label-sm text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Assessment Components</span>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  ${components.map(cmp => {
                    const isGraded = cmp.earned !== null && cmp.earned !== undefined;
                    return `
                      <div class="flex items-center justify-between p-2 rounded-xl bg-surface-container-lowest/60 border border-glass-border-subtle">
                        <div class="flex flex-col min-w-0 pr-2">
                          <span class="font-label-sm text-label-sm text-text-primary font-medium truncate" title="${App.escapeHtml(cmp.name)}">${App.escapeHtml(cmp.name)}</span>
                          <span class="font-label-sm text-[10px] text-text-muted">Max ${cmp.max} pts</span>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min="0"
                            max="${cmp.max}"
                            step="0.5"
                            placeholder="--"
                            value="${isGraded ? cmp.earned : ''}"
                            aria-label="Score for ${App.escapeHtml(cmp.name)} in ${App.escapeHtml(course.name)}"
                            data-course-id="${App.escapeHtml(course.id)}"
                            data-component-id="${App.escapeHtml(cmp.id)}"
                            class="w-14 px-1.5 py-1 text-center bg-surface-container-high rounded-lg text-text-primary font-mono-timer text-body-sm outline-none border border-glass-border focus:border-primary-container component-score-input"
                          />
                          <span class="font-label-sm text-[11px] text-text-muted">/${cmp.max}</span>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>

              <!-- What-If Section -->
              <div class="course-what-if-slot">
                ${whatDoINeedHtml}
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Wire Card Toggle listeners
    elements.coursesListContainer.querySelectorAll('.course-card-toggle').forEach(toggleEl => {
      toggleEl.addEventListener('click', (e) => {
        if (e.target.closest('.edit-course-btn')) return;
        const courseId = toggleEl.getAttribute('data-course-id');
        toggleCourse(courseId);
      });

      toggleEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('.edit-course-btn')) return;
          e.preventDefault();
          const courseId = toggleEl.getAttribute('data-course-id');
          toggleCourse(courseId);
        }
      });
    });

    // Wire Edit Button listeners (with stopPropagation)
    elements.coursesListContainer.querySelectorAll('.edit-course-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cId = btn.getAttribute('data-course-id');
        const c = (Storage.getCourses ? Storage.getCourses() : []).find(item => item.id === cId);
        if (c) openCourseModal(c);
      });
      btn.addEventListener('keydown', (e) => {
        e.stopPropagation();
      });
    });

    // Wire Inline Score Input listeners (with stopPropagation & in-place update)
    elements.coursesListContainer.querySelectorAll('.component-score-input').forEach(input => {
      input.addEventListener('click', (e) => e.stopPropagation());
      input.addEventListener('keydown', (e) => e.stopPropagation());
      input.addEventListener('change', () => {
        const courseId = input.getAttribute('data-course-id');
        const componentId = input.getAttribute('data-component-id');
        const val = input.value.trim() === '' ? null : Number(input.value);

        const oldCourses = Storage.getCourses ? Storage.getCourses() : [];
        const oldCourse = oldCourses.find(c => c.id === courseId);
        const oldStatus = oldCourse ? GpaUtils.courseStatus(oldCourse, getActiveScaleId()) : null;
        const oldGp = oldStatus ? oldStatus.grade.gp : null;

        const updated = Storage.setComponentScore(courseId, componentId, val);
        if (updated) {
          // Check XP and Badges
          if (typeof Achievements !== 'undefined' && Achievements.awardGpaXP) {
            Achievements.awardGpaXP(updated, oldGp);
          }
          renderSummary();
          updateCourseCardInPlace(courseId);
        }
      });
    });
  }

  function openCourseModal(existingCourse) {
    const isEdit = Boolean(existingCourse);
    const availableSemesters = getAvailableSemesters(Storage.getCourses ? Storage.getCourses() : []);

    const name = existingCourse ? existingCourse.name : '';
    const color = existingCourse ? (existingCourse.color || '#2563EB') : '#2563EB';
    const targetHours = existingCourse ? (existingCourse.targetHours || 10) : 10;
    const credits = existingCourse ? existingCourse.creditHours : 3;
    const semester = existingCourse ? (existingCourse.semester || '') : (selectedSemester !== 'all' ? selectedSemester : 'Year 1 - Sem 1');
    const finalized = existingCourse ? Boolean(existingCourse.finalized) : false;
    const currentScaleId = existingCourse && existingCourse.scaleId ? existingCourse.scaleId : '';
    const scaleIds = GpaUtils.SCALE_IDS || Object.keys(GpaUtils.GRADING_SCALES);
    const activeScaleMeta = GpaUtils.getScaleMeta(getActiveScaleId());

    let components = existingCourse && Array.isArray(existingCourse.components)
      ? existingCourse.components.map(c => ({ ...c }))
      : [
          { id: Storage.generateId ? Storage.generateId() : 'cmp_1', name: 'Mid Exam', max: 30, earned: null },
          { id: Storage.generateId ? Storage.generateId() : 'cmp_2', name: 'Final Exam', max: 60, earned: null },
          { id: Storage.generateId ? Storage.generateId() : 'cmp_3', name: 'Class Assessment', max: 10, earned: null }
        ];

    const content = `
      <form id="course-form" class="flex flex-col gap-3.5 select-none">
        <div class="flex items-center gap-2">
          <div class="flex-1 flex flex-col gap-1">
            <label class="font-label-sm text-label-sm text-text-secondary" for="course-name-input">Course Name</label>
            <input
              id="course-name-input"
              type="text"
              required
              maxlength="200"
              placeholder="e.g. Data Structures & Algorithms"
              value="${App.escapeHtml(name)}"
              class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container"
            />
          </div>
          <div class="flex flex-col gap-1 shrink-0">
            <label class="font-label-sm text-label-sm text-text-secondary" for="course-color-input">Color</label>
            <input
              type="color"
              id="course-color-input"
              value="${App.escapeHtml(color)}"
              class="w-12 h-10 rounded-xl bg-transparent border-none cursor-pointer p-0"
            />
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="flex flex-col gap-1">
            <label class="font-label-sm text-label-sm text-text-secondary" for="course-credits-input">Credits</label>
            <input
              id="course-credits-input"
              type="number"
              min="0.5"
              max="12"
              step="0.5"
              value="${credits}"
              required
              class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container"
            />
          </div>

          <div class="flex flex-col gap-1">
            <label class="font-label-sm text-label-sm text-text-secondary" for="course-semester-input">Semester</label>
            <input
              id="course-semester-input"
              type="text"
              list="semester-options"
              maxlength="100"
              placeholder="e.g. Semester 1"
              value="${App.escapeHtml(semester)}"
              required
              class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container"
            />
            <datalist id="semester-options">
              ${availableSemesters.map(s => `<option value="${App.escapeHtml(s)}">`).join('')}
            </datalist>
          </div>

          <div class="flex flex-col gap-1">
            <label class="font-label-sm text-label-sm text-text-secondary" for="course-target-hours-input">Target (hrs)</label>
            <input
              id="course-target-hours-input"
              type="number"
              min="1"
              max="1000"
              step="1"
              value="${targetHours}"
              required
              class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container"
            />
          </div>
        </div>

        <div class="flex flex-col gap-1">
          <label class="font-label-sm text-label-sm text-text-secondary" for="course-scale-select">Grading scale</label>
          <select
            id="course-scale-select"
            class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container cursor-pointer"
          >
            <option value=""${currentScaleId === '' ? ' selected' : ''}>Use default (${App.escapeHtml(activeScaleMeta.name)})</option>
            ${scaleIds.map(id => {
              const meta = GpaUtils.getScaleMeta(id);
              return `<option value="${App.escapeHtml(id)}"${currentScaleId === id ? ' selected' : ''}>${App.escapeHtml(meta.name)}</option>`;
            }).join('')}
          </select>
        </div>

        <div class="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-lowest/60 border border-glass-border">
          <div class="flex flex-col">
            <span class="font-label-sm text-label-sm text-text-primary font-semibold">Course Finalized</span>
            <span class="font-label-sm text-[11px] text-text-secondary">Mark final grade as recorded</span>
          </div>
          <input
            type="checkbox"
            id="course-finalized-checkbox"
            ${finalized ? 'checked' : ''}
            class="w-5 h-5 rounded accent-primary-container cursor-pointer"
          />
        </div>

        <!-- Dynamic Components Section -->
        <div class="flex flex-col gap-2 pt-2 border-t border-glass-border">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="font-label-sm text-label-sm text-text-primary font-semibold">Assessment Components</span>
              <span class="font-label-sm text-[11px] px-2 py-0.5 rounded-full font-bold" id="modal-components-total-badge">
                Total: 100 / 100
              </span>
            </div>
            <button type="button" id="add-component-row-btn" class="flex items-center gap-1 text-primary-container hover:text-accent-hover font-label-sm text-[12px] font-semibold">
              <span class="material-symbols-outlined text-[16px]">add</span>
              <span>Add</span>
            </button>
          </div>

          <div class="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1" id="modal-components-list">
            <!-- Populated dynamically -->
          </div>
        </div>
      </form>
    `;

    const footer = `
      <div class="flex items-center justify-between w-full">
        ${isEdit ? '<button type="button" class="px-4 py-2 rounded-full font-label-md text-error hover:bg-error/10 transition-colors" data-action="delete">Delete Course</button>' : '<div></div>'}
        <div class="flex items-center gap-2">
          <button type="button" class="px-4 py-2 rounded-full font-label-md text-text-secondary hover:text-text-primary transition-colors" data-action="cancel">Cancel</button>
          <button type="button" class="px-5 py-2 rounded-full font-label-md bg-primary-container text-surface-base font-semibold hover:bg-accent-hover transition-colors" data-action="save">${isEdit ? 'Save Changes' : 'Create Course'}</button>
        </div>
      </div>
    `;

    const modal = App.createModal({
      id: 'course-editor-modal',
      title: isEdit ? 'Edit Course' : 'Add Course',
      content,
      footer
    });

    const componentsList = modal.querySelector('#modal-components-list');
    const totalBadge = modal.querySelector('#modal-components-total-badge');

    function updateRunningTotal() {
      const rows = componentsList.querySelectorAll('.component-row');
      let sum = 0;
      rows.forEach(r => {
        const maxInput = r.querySelector('.component-max-input');
        const v = maxInput ? Number(maxInput.value) : 0;
        if (Number.isFinite(v)) sum += v;
      });

      if (totalBadge) {
        totalBadge.textContent = `Total: ${sum} / 100`;
        if (sum === 100) {
          totalBadge.className = 'font-label-sm text-[11px] px-2 py-0.5 rounded-full font-bold bg-primary-container/20 text-primary-container';
        } else {
          totalBadge.className = 'font-label-sm text-[11px] px-2 py-0.5 rounded-full font-bold bg-error-container/30 text-error';
        }
      }
      return sum;
    }

    function renderComponentRows() {
      componentsList.innerHTML = components.map((cmp, idx) => `
        <div class="flex items-center gap-2 p-2 rounded-xl bg-surface-container-lowest/80 component-row" data-cmp-id="${App.escapeHtml(cmp.id || '')}">
          <input
            type="text"
            required
            maxlength="100"
            placeholder="Component name"
            value="${App.escapeHtml(cmp.name || '')}"
            class="flex-1 bg-transparent text-text-primary text-body-sm outline-none component-name-input"
          />
          <div class="flex items-center gap-1 shrink-0">
            <input
              type="number"
              min="1"
              max="100"
              required
              value="${cmp.max}"
              placeholder="Max"
              class="w-14 px-1.5 py-1 text-center bg-surface-container-high rounded text-text-primary text-body-sm outline-none border border-glass-border component-max-input"
            />
            <span class="font-label-sm text-[11px] text-text-muted">pts</span>
          </div>
          <button type="button" aria-label="Remove component" class="p-1 text-text-muted hover:text-error transition-colors remove-cmp-btn">
            <span class="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      `).join('');

      componentsList.querySelectorAll('.component-max-input').forEach(input => {
        input.addEventListener('input', updateRunningTotal);
      });

      componentsList.querySelectorAll('.remove-cmp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const row = btn.closest('.component-row');
          if (row) {
            row.remove();
            updateRunningTotal();
          }
        });
      });

      updateRunningTotal();
    }

    renderComponentRows();

    const addRowBtn = modal.querySelector('#add-component-row-btn');
    if (addRowBtn) {
      addRowBtn.addEventListener('click', () => {
        components.push({
          id: Storage.generateId ? Storage.generateId() : 'cmp_' + Date.now(),
          name: '',
          max: 10,
          earned: null
        });
        renderComponentRows();
        const inputs = componentsList.querySelectorAll('.component-name-input');
        if (inputs.length > 0) inputs[inputs.length - 1].focus();
      });
    }

    // Save action
    const saveBtn = modal.querySelector('[data-action="save"]');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const nameInput = modal.querySelector('#course-name-input');
        const colorInput = modal.querySelector('#course-color-input');
        const targetHoursInput = modal.querySelector('#course-target-hours-input');
        const creditsInput = modal.querySelector('#course-credits-input');
        const semesterInput = modal.querySelector('#course-semester-input');
        const finalizedBox = modal.querySelector('#course-finalized-checkbox');
        const scaleSelect = modal.querySelector('#course-scale-select');
        const rawScaleId = scaleSelect ? scaleSelect.value.trim() : '';
        const selectedScaleId = rawScaleId && GpaUtils.isValidScaleId(rawScaleId) ? rawScaleId : null;

        const courseName = nameInput ? nameInput.value.trim() : '';
        if (!courseName) {
          App.showToast('Please enter a course name', 'warning');
          if (nameInput) nameInput.focus();
          return;
        }

        const courseColor = colorInput ? colorInput.value : '#2563EB';
        const targetHoursVal = targetHoursInput ? parseInt(targetHoursInput.value, 10) : 10;
        const creditHours = creditsInput ? Number(creditsInput.value) : 3;
        if (!Number.isFinite(creditHours) || creditHours < 0.5 || creditHours > 12) {
          App.showToast('Credit hours must be between 0.5 and 12', 'warning');
          if (creditsInput) creditsInput.focus();
          return;
        }

        const courseSemester = semesterInput ? semesterInput.value.trim() : '';
        if (!courseSemester) {
          App.showToast('Please enter a semester', 'warning');
          if (semesterInput) semesterInput.focus();
          return;
        }

        // Validate components sum
        const rows = componentsList.querySelectorAll('.component-row');
        if (rows.length === 0) {
          App.showToast('Course must have at least one assessment component', 'warning');
          return;
        }

        let totalMax = 0;
        const updatedComponents = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const cmpId = row.getAttribute('data-cmp-id') || Storage.generateId();
          const nameVal = row.querySelector('.component-name-input')?.value.trim() || 'Component';
          const maxVal = Number(row.querySelector('.component-max-input')?.value);

          if (!Number.isFinite(maxVal) || maxVal <= 0) {
            App.showToast('Each component max points must be greater than 0', 'warning');
            return;
          }

          totalMax += maxVal;

          // Preserve earned score if exists
          const oldCmp = existingCourse?.components?.find(c => c.id === cmpId);
          const earned = oldCmp ? oldCmp.earned : null;

          updatedComponents.push({
            id: cmpId,
            name: nameVal,
            max: maxVal,
            earned: earned !== null ? Math.min(maxVal, earned) : null
          });
        }

        if (totalMax !== 100) {
          App.showToast(`Component weights must sum to exactly 100 (current total: ${totalMax})`, 'warning');
          return;
        }

        const courseData = {
          name: courseName,
          color: courseColor,
          targetHours: Number.isFinite(targetHoursVal) ? Math.max(1, Math.min(1000, targetHoursVal)) : 10,
          creditHours,
          semester: courseSemester,
          subject: courseName,
          finalized: Boolean(finalizedBox && finalizedBox.checked),
          scaleId: selectedScaleId,
          components: updatedComponents
        };

        if (isEdit) {
          const prevFinalized = Boolean(existingCourse.finalized);
          const prevComponentsJson = JSON.stringify((existingCourse.components || []).map(c => ({ id: c.id, max: c.max, earned: c.earned })));
          const nextComponentsJson = JSON.stringify(updatedComponents.map(c => ({ id: c.id, max: c.max, earned: c.earned })));
          const gradeInputsChanged = (courseData.finalized !== prevFinalized) || (nextComponentsJson !== prevComponentsJson);

          const updated = Storage.updateCourse(existingCourse.id, courseData);
          if (updated && gradeInputsChanged && typeof Achievements !== 'undefined' && Achievements.awardGpaXP) {
            Achievements.awardGpaXP(updated, null);
          }
          App.showToast('Course updated!', 'success');
        } else {
          const created = Storage.addCourse(courseData);
          if (created && typeof Achievements !== 'undefined' && Achievements.awardGpaXP) {
            Achievements.awardGpaXP(created, null);
          }
          if (created && created.id) {
            expandedCourseIds.add(created.id);
            saveExpandedState();
          }
          App.showToast('Course created!', 'success');
        }

        App.closeModal(modal);
        render();
      });
    }

    // Cancel action
    const cancelBtn = modal.querySelector('[data-action="cancel"]');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => App.closeModal(modal));
    }

    // Delete action
    const deleteBtn = modal.querySelector('[data-action="delete"]');
    if (deleteBtn && isEdit) {
      deleteBtn.addEventListener('click', async () => {
        const confirmed = await App.confirm({
          title: 'Delete Course',
          message: `Are you sure you want to delete "${existingCourse.name}"? This cannot be undone.`,
          confirmText: 'Delete',
          danger: true
        });
        if (confirmed) {
          Storage.deleteCourse(existingCourse.id);
          expandedCourseIds.delete(existingCourse.id);
          saveExpandedState();
          App.showToast('Course deleted', 'info');
          App.closeModal(modal);
          render();
        }
      });
    }

    App.openModal(modal);
  }

  function openEditTargetGpaModal() {
    const goals = Storage.getGoals ? Storage.getGoals() : {};
    const scaleMeta = GpaUtils.getScaleMeta(getActiveScaleId());
    const maxGp = Number.isFinite(scaleMeta.maxGp) ? scaleMeta.maxGp : 4;
    const currentTarget = Number.isFinite(Number(goals.target_gpa)) ? Number(goals.target_gpa) : Math.min(maxGp, 3.50);

    const content = `
      <form id="target-gpa-form" class="flex flex-col gap-3">
        <label class="font-label-sm text-label-sm text-text-secondary" for="modal-target-gpa-input">
          Target Cumulative GPA (0.00 – ${maxGp.toFixed(2)})
        </label>
        <input
          type="number"
          id="modal-target-gpa-input"
          min="0"
          max="${maxGp}"
          step="0.05"
          required
          value="${currentTarget.toFixed(2)}"
          class="w-full bg-surface-container-lowest/80 rounded-xl px-3 py-2 text-text-primary text-body-md border border-glass-border outline-none focus:border-primary-container"
        />
        <p class="font-body-sm text-[11px] text-text-muted">
          Your target GPA highlights required assessment scores on in-progress courses.
        </p>
      </form>
    `;

    const footer = `
      <button type="button" class="px-4 py-2 rounded-full font-label-md text-text-secondary hover:text-text-primary transition-colors" data-action="cancel">Cancel</button>
      <button type="button" class="px-5 py-2 rounded-full font-label-md bg-primary-container text-surface-base font-semibold hover:bg-accent-hover transition-colors" data-action="save">Save Target</button>
    `;

    const modal = App.createModal({
      id: 'target-gpa-modal',
      title: 'Edit Target GPA',
      content,
      footer
    });

    const saveBtn = modal.querySelector('[data-action="save"]');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const input = modal.querySelector('#modal-target-gpa-input');
        const val = input ? parseFloat(input.value) : NaN;
        if (!Number.isFinite(val) || val < 0 || val > maxGp) {
          App.showToast(`Target GPA must be between 0.00 and ${maxGp.toFixed(2)}`, 'warning');
          if (input) input.focus();
          return;
        }

        Storage.updateGoals({ target_gpa: val });
        App.showToast('Target GPA updated!', 'success');
        App.closeModal(modal);
        render();
      });
    }

    const cancelBtn = modal.querySelector('[data-action="cancel"]');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => App.closeModal(modal));
    }

    App.openModal(modal);
  }

  function setupEventListeners() {
    if (elements.toggleProjectedBtn) {
      elements.toggleProjectedBtn.addEventListener('click', () => {
        includeProjected = !includeProjected;
        elements.toggleProjectedBtn.setAttribute('aria-checked', String(includeProjected));
        if (includeProjected) {
          elements.toggleProjectedBtn.className = 'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none bg-primary-container';
          if (elements.toggleProjectedDot) elements.toggleProjectedDot.className = 'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out translate-x-5';
        } else {
          elements.toggleProjectedBtn.className = 'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none bg-surface-container-high';
          if (elements.toggleProjectedDot) elements.toggleProjectedDot.className = 'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out translate-x-0';
        }
        render();
      });
    }

    if (elements.editTargetGpaBtn) {
      elements.editTargetGpaBtn.addEventListener('click', openEditTargetGpaModal);
    }

    if (elements.addCourseBtn) {
      elements.addCourseBtn.addEventListener('click', () => openCourseModal(null));
    }

    if (elements.toggleAllCoursesBtn) {
      elements.toggleAllCoursesBtn.addEventListener('click', () => {
        const courses = Storage.getCourses ? Storage.getCourses() : [];
        let displayCourses = courses;
        if (selectedSemester !== 'all') {
          displayCourses = courses.filter(c => (c.semester || 'Unassigned') === selectedSemester);
        }
        if (displayCourses.length === 0) return;

        const allExpanded = displayCourses.every(c => expandedCourseIds.has(c.id));
        if (allExpanded) {
          displayCourses.forEach(c => expandedCourseIds.delete(c.id));
        } else {
          displayCourses.forEach(c => expandedCourseIds.add(c.id));
        }
        saveExpandedState();
        updateToggleAllBtn();
        renderCoursesList();
      });
    }

    if (elements.gpaScaleSelect) {
      elements.gpaScaleSelect.addEventListener('change', () => {
        const nextScale = elements.gpaScaleSelect.value;
        if (Storage.updateSetting('gpa_scale', nextScale)) {
          render();
        }
      });
    }

    if (elements.scaleRefToggle && elements.scaleRefCard && elements.scaleRefBody) {
      elements.scaleRefToggle.addEventListener('click', () => {
        const isExpanded = elements.scaleRefCard.getAttribute('data-expanded') === 'true';
        const willExpand = !isExpanded;
        elements.scaleRefCard.setAttribute('data-expanded', String(willExpand));
        elements.scaleRefToggle.setAttribute('aria-expanded', String(willExpand));
        if (willExpand) {
          elements.scaleRefBody.removeAttribute('inert');
          elements.scaleRefBody.setAttribute('aria-hidden', 'false');
        } else {
          elements.scaleRefBody.setAttribute('inert', '');
          elements.scaleRefBody.setAttribute('aria-hidden', 'true');
        }
        if (elements.scaleRefChevron) {
          elements.scaleRefChevron.style.transform = willExpand ? 'rotate(180deg)' : 'rotate(0deg)';
        }
      });
    }

    window.addEventListener('studyflow_taskDataChanged', render);
  }

  function checkUrlParams() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add') {
      openCourseModal(null);
    }
  }

  function render() {
    populateGlobalScaleSelect();
    renderSemesterTabs();
    renderSummary();
    renderCoursesList();
    renderScaleReferenceCard();
  }

  function init() {
    if (Storage.migrateGpaScale) Storage.migrateGpaScale();
    loadExpandedState();
    initElements();
    setupEventListeners();
    render();
    checkUrlParams();
  }

  return {
    init,
    render,
    openCourseModal,
    openEditTargetGpaModal,
    isCourseExpanded,
    setCourseExpanded,
    toggleCourse,
    getExpandedCourseIds: () => new Set(expandedCourseIds)
  };
})();

window.Gpa = Gpa;
