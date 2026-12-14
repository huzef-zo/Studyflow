/**
 * StudyFlow - GPA Calculation Engine
 * Pure utility functions for grade conversion, course status, what-if analysis, and GPA aggregation.
 * No DOM access, no Storage access.
 */

const GpaUtils = (function() {
  'use strict';

  /**
   * Grading scale presets (single source of truth).
   * Each scale's rows are sorted descending by minimum raw mark.
   * Each row shape: { min, gp, letter, label, fail }
   */
  const GRADING_SCALES = {
    scale_a: {
      id: 'scale_a',
      name: 'Scale A - A to F',
      maxGp: 4.00,
      rows: [
        { min: 93, gp: 4.00, letter: 'A',  label: 'Excellent',    fail: false },
        { min: 90, gp: 3.70, letter: 'A-', label: 'Excellent',    fail: false },
        { min: 87, gp: 3.30, letter: 'B+', label: 'Very Good',    fail: false },
        { min: 83, gp: 3.00, letter: 'B',  label: 'Good',         fail: false },
        { min: 80, gp: 2.70, letter: 'B-', label: 'Good',         fail: false },
        { min: 77, gp: 2.30, letter: 'C+', label: 'Satisfactory', fail: false },
        { min: 73, gp: 2.00, letter: 'C',  label: 'Satisfactory', fail: false },
        { min: 70, gp: 1.70, letter: 'C-', label: 'Fair',         fail: false },
        { min: 67, gp: 1.30, letter: 'D+', label: 'Poor',         fail: false },
        { min: 63, gp: 1.00, letter: 'D',  label: 'Poor',         fail: false },
        { min: 60, gp: 0.70, letter: 'D-', label: 'Very Poor',    fail: false },
        { min: 0,  gp: 0.00, letter: 'F',  label: 'Fail',         fail: true  }
      ]
    },
    scale_b: {
      id: 'scale_b',
      name: 'Scale B - A+ to Fx',
      maxGp: 4.00,
      rows: [
        { min: 90, gp: 4.00, letter: 'A+', label: 'Excellent',    fail: false },
        { min: 85, gp: 4.00, letter: 'A',  label: 'Excellent',    fail: false },
        { min: 80, gp: 3.75, letter: 'A-', label: 'Very Good',    fail: false },
        { min: 75, gp: 3.50, letter: 'B+', label: 'Very Good',    fail: false },
        { min: 70, gp: 3.00, letter: 'B',  label: 'Good',         fail: false },
        { min: 65, gp: 2.75, letter: 'B-', label: 'Good',         fail: false },
        { min: 60, gp: 2.50, letter: 'C+', label: 'Satisfactory', fail: false },
        { min: 50, gp: 2.00, letter: 'C',  label: 'Satisfactory', fail: false },
        { min: 45, gp: 1.75, letter: 'C-', label: 'Fair',         fail: false },
        { min: 40, gp: 1.00, letter: 'D',  label: 'Poor',         fail: false },
        // ASSUMPTION: the screenshot source was cut off, so Fx meaning and the below-35 grade are assumed and easy to edit in this one table.
        { min: 35, gp: 0.00, letter: 'Fx', label: 'Fail (final exam retake / re-exam eligible)', fail: true },
        { min: 0,  gp: 0.00, letter: 'F',  label: 'Fail',         fail: true  }
      ]
    }
  };

  const SCALE_IDS = Object.keys(GRADING_SCALES);
  const DEFAULT_SCALE_ID = 'scale_b';
  const GRADING_SCALE = GRADING_SCALES[DEFAULT_SCALE_ID].rows;

  function isValidScaleId(scaleId) {
    return typeof scaleId === 'string' && Object.prototype.hasOwnProperty.call(GRADING_SCALES, scaleId);
  }

  function resolveScaleId(scaleId) {
    return isValidScaleId(scaleId) ? scaleId : DEFAULT_SCALE_ID;
  }

  function getScaleMeta(scaleId) {
    return GRADING_SCALES[resolveScaleId(scaleId)];
  }

  function getScaleRows(scaleId) {
    return getScaleMeta(scaleId).rows;
  }

  function getEffectiveScaleId(course, defaultScaleId) {
    if (course && isValidScaleId(course.scaleId)) {
      return course.scaleId;
    }
    return resolveScaleId(defaultScaleId);
  }

  /**
   * Convert a raw mark (0-100) to its corresponding grade point, letter, label, and fail flag.
   * Rounds raw mark to the nearest whole integer first.
   */
  function rawToGrade(mark, scaleId) {
    const rows = getScaleRows(scaleId);
    const fallback = rows[rows.length - 1];
    if (!Number.isFinite(mark)) {
      return { gp: fallback.gp, letter: fallback.letter, label: fallback.label, fail: Boolean(fallback.fail) };
    }
    const rounded = Math.round(mark);
    for (let i = 0; i < rows.length; i++) {
      if (rounded >= rows[i].min) {
        const row = rows[i];
        return { gp: row.gp, letter: row.letter, label: row.label, fail: Boolean(row.fail) };
      }
    }
    return { gp: fallback.gp, letter: fallback.letter, label: fallback.label, fail: Boolean(fallback.fail) };
  }

  /**
   * Convert a GPA value (0 - maxGp) to a standing grade row on the given scale.
   * Picks the first row (highest min) with gpa >= row.gp.
   */
  function gpaToGrade(gpa, scaleId) {
    const rows = getScaleRows(scaleId);
    const fallback = rows[rows.length - 1];
    if (!Number.isFinite(gpa)) {
      return { gp: fallback.gp, letter: fallback.letter, label: fallback.label, fail: Boolean(fallback.fail) };
    }
    for (let i = 0; i < rows.length; i++) {
      if (gpa >= rows[i].gp) {
        const row = rows[i];
        return { gp: row.gp, letter: row.letter, label: row.label, fail: Boolean(row.fail) };
      }
    }
    return { gp: fallback.gp, letter: fallback.letter, label: fallback.label, fail: Boolean(fallback.fail) };
  }

  /**
   * Find the target scale row matching targetGpa:
   * picks the lowest-min row whose gp >= targetGpa.
   * Returns null if no row satisfies gp >= targetGpa.
   */
  function getTargetRow(targetGpa, scaleId) {
    const rows = getScaleRows(scaleId);
    if (!Number.isFinite(targetGpa)) return null;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].gp >= targetGpa) {
        return { ...rows[i] };
      }
    }
    return null;
  }

  /**
   * Calculate detailed grading status for a course.
   * Course object shape: { id, name, creditHours, scaleId?, components: [{ id, name, max, earned }] }
   */
  function courseStatus(course, defaultScaleId) {
    const effectiveScaleId = getEffectiveScaleId(course, defaultScaleId);
    const components = Array.isArray(course?.components) ? course.components : [];
    let earned = 0;
    let gradedMax = 0;
    let ungradedMax = 0;
    let hasUngraded = false;

    for (let i = 0; i < components.length; i++) {
      const c = components[i];
      const max = Number.isFinite(Number(c.max)) ? Number(c.max) : 0;
      if (c.earned !== null && c.earned !== undefined && Number.isFinite(Number(c.earned))) {
        const e = Number(c.earned);
        earned += Math.max(0, Math.min(max, e));
        gradedMax += max;
      } else {
        ungradedMax += max;
        hasUngraded = true;
      }
    }

    const currentMark = earned;
    const isComplete = !hasUngraded && components.length > 0;
    const percentOfGraded = gradedMax > 0 ? (earned / gradedMax) * 100 : null;
    const projectedMark = percentOfGraded !== null ? percentOfGraded : null;
    const bestCaseMark = earned + ungradedMax;
    const worstCaseMark = earned;

    let grade;
    if (isComplete) {
      grade = { ...rawToGrade(currentMark, effectiveScaleId), isProjected: false };
    } else if (projectedMark !== null) {
      grade = { ...rawToGrade(projectedMark, effectiveScaleId), isProjected: true };
    } else {
      grade = { ...rawToGrade(0, effectiveScaleId), isProjected: true };
    }

    return {
      earned,
      gradedMax,
      ungradedMax,
      currentMark,
      percentOfGraded,
      projectedMark,
      bestCaseMark,
      worstCaseMark,
      isComplete,
      scaleId: effectiveScaleId,
      grade
    };
  }

  /**
   * Determine required score on remaining ungraded points to reach targetMark.
   * targetMark: number (0-100)
   * Returns:
   *  - { status: 'secured', pointsNeeded: 0, percentNeeded: 0 }
   *  - { status: 'unreachable', pointsNeeded: ..., percentNeeded: ... }
   *  - { status: 'reachable', pointsNeeded, percentNeeded }
   */
  function requiredOnRemaining(course, targetMark, defaultScaleId) {
    const status = courseStatus(course, defaultScaleId);
    const needed = targetMark - status.earned;

    if (needed <= 0) {
      return { status: 'secured', pointsNeeded: 0, percentNeeded: 0 };
    }

    if (status.bestCaseMark < targetMark || status.ungradedMax <= 0) {
      return { status: 'unreachable', pointsNeeded: needed, percentNeeded: null };
    }

    const percentNeeded = (needed / status.ungradedMax) * 100;
    return {
      status: 'reachable',
      pointsNeeded: Math.round(needed * 100) / 100,
      percentNeeded: Math.round(percentNeeded * 10) / 10
    };
  }

  /**
   * Calculate credit-weighted semester or cumulative GPA.
   * Options: { includeProjected: boolean, defaultScaleId?: string }
   * Formula: sum(gp * creditHours) / sum(creditHours)
   */
  function calculateWeightedGpa(courses, options = {}) {
    if (!Array.isArray(courses) || courses.length === 0) {
      return { gpa: 0, totalCredits: 0, countedCourses: 0 };
    }

    const includeProjected = Boolean(options.includeProjected);
    const defaultScaleId = options.defaultScaleId;
    let totalQualityPoints = 0;
    let totalCredits = 0;
    let countedCourses = 0;

    for (let i = 0; i < courses.length; i++) {
      const course = courses[i];
      const status = courseStatus(course, defaultScaleId);
      const isCountable = course.finalized || status.isComplete || (includeProjected && status.gradedMax > 0);

      if (!isCountable) continue;

      const credits = Number.isFinite(Number(course.creditHours)) ? Number(course.creditHours) : 3;
      const gp = status.grade.gp;

      totalQualityPoints += gp * credits;
      totalCredits += credits;
      countedCourses++;
    }

    if (totalCredits <= 0) {
      return { gpa: 0, totalCredits: 0, countedCourses: 0 };
    }

    const rawGpa = totalQualityPoints / totalCredits;
    const roundedGpa = Math.round(rawGpa * 100) / 100;

    return {
      gpa: roundedGpa,
      rawGpa,
      totalCredits,
      countedCourses
    };
  }

  function semesterGpa(courses, options = {}) {
    return calculateWeightedGpa(courses, options);
  }

  function cgpa(courses, options = {}) {
    return calculateWeightedGpa(courses, options);
  }

  /**
   * Group courses by semester string (e.g. "Year 1 - Sem 1").
   * Preserves insertion order of semesters encountered.
   */
  function groupBySemester(courses) {
    const groups = {};
    if (!Array.isArray(courses)) return groups;

    for (let i = 0; i < courses.length; i++) {
      const c = courses[i];
      const sem = (c.semester && typeof c.semester === 'string' && c.semester.trim()) ? c.semester.trim() : 'Unassigned';
      if (!groups[sem]) {
        groups[sem] = [];
      }
      groups[sem].push(c);
    }
    return groups;
  }

  return {
    GRADING_SCALES,
    GRADING_SCALE,
    SCALE_IDS,
    DEFAULT_SCALE_ID,
    isValidScaleId,
    resolveScaleId,
    getScaleMeta,
    getScaleRows,
    getEffectiveScaleId,
    rawToGrade,
    gpaToGrade,
    getTargetRow,
    courseStatus,
    requiredOnRemaining,
    semesterGpa,
    cgpa,
    groupBySemester
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GpaUtils;
}
if (typeof window !== 'undefined') {
  window.GpaUtils = GpaUtils;
}
