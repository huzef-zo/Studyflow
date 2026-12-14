/**
 * Test Suite: GPA Engine, Storage, XP Anti-Farming, and Security Hardening
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Setup mock browser environment
let storageStore = {};
let sessionStore = {};
const mockLocalStorage = {
  getItem: (key) => storageStore[key] || null,
  setItem: (key, val) => { storageStore[key] = String(val); },
  removeItem: (key) => { delete storageStore[key]; },
  clear: () => { storageStore = {}; }
};
const mockSessionStorage = {
  getItem: (key) => sessionStore[key] || null,
  setItem: (key, val) => { sessionStore[key] = String(val); },
  removeItem: (key) => { delete sessionStore[key]; },
  clear: () => { sessionStore = {}; }
};

const sandbox = {
  localStorage: mockLocalStorage,
  sessionStorage: mockSessionStorage,
  document: { querySelectorAll: () => [], getElementById: () => null },
  URLSearchParams: class { constructor() {} get() { return null; } },
  CustomEvent: class {
    constructor(type, detail) {
      this.type = type;
      this.detail = detail;
    }
  },
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  App: {
    showToast: () => {},
    escapeHtml: (s) => String(s || ''),
    createModal: () => ({ querySelector: () => ({ onclick: null }) }),
    openModal: () => {},
    closeModal: () => {}
  },
  console: console
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.dispatchEvent = () => {};
sandbox.window.location = { search: '' };

const storageCode = fs.readFileSync(path.join(__dirname, '../js/storage.js'), 'utf8');
const gpaUtilsCode = fs.readFileSync(path.join(__dirname, '../js/gpa-utils.js'), 'utf8');
const achievementsCode = fs.readFileSync(path.join(__dirname, '../js/achievements.js'), 'utf8');
const gpaCode = fs.readFileSync(path.join(__dirname, '../js/gpa.js'), 'utf8');

vm.createContext(sandbox);
vm.runInContext(storageCode, sandbox);
vm.runInContext(gpaUtilsCode, sandbox);
vm.runInContext(achievementsCode, sandbox);
vm.runInContext(gpaCode, sandbox);

const { Storage, GpaUtils, Achievements, Gpa } = sandbox;

test('Grading scale A: boundary marks and rounding', () => {
  // Boundary tests with explicit scaleId 'scale_a':
  // 93-100 -> 4.00 A
  assert.strictEqual(GpaUtils.rawToGrade(100, 'scale_a').letter, 'A');
  assert.strictEqual(GpaUtils.rawToGrade(100, 'scale_a').gp, 4.00);
  assert.strictEqual(GpaUtils.rawToGrade(100, 'scale_a').fail, false);
  assert.strictEqual(GpaUtils.rawToGrade(93, 'scale_a').letter, 'A');
  assert.strictEqual(GpaUtils.rawToGrade(93, 'scale_a').gp, 4.00);

  // 92.5 rounds to 93 -> A
  assert.strictEqual(GpaUtils.rawToGrade(92.5, 'scale_a').letter, 'A');
  assert.strictEqual(GpaUtils.rawToGrade(92.5, 'scale_a').gp, 4.00);

  // 92.4 rounds to 92 -> A-
  assert.strictEqual(GpaUtils.rawToGrade(92.4, 'scale_a').letter, 'A-');
  assert.strictEqual(GpaUtils.rawToGrade(92, 'scale_a').letter, 'A-');
  assert.strictEqual(GpaUtils.rawToGrade(90, 'scale_a').letter, 'A-');
  assert.strictEqual(GpaUtils.rawToGrade(90, 'scale_a').gp, 3.70);

  // 89/90 boundary
  assert.strictEqual(GpaUtils.rawToGrade(89, 'scale_a').letter, 'B+');
  assert.strictEqual(GpaUtils.rawToGrade(89, 'scale_a').gp, 3.30);
  assert.strictEqual(GpaUtils.rawToGrade(87, 'scale_a').letter, 'B+');

  // 86/87 boundary
  assert.strictEqual(GpaUtils.rawToGrade(86, 'scale_a').letter, 'B');
  assert.strictEqual(GpaUtils.rawToGrade(86, 'scale_a').gp, 3.00);
  assert.strictEqual(GpaUtils.rawToGrade(83, 'scale_a').letter, 'B');

  // 82/83 boundary
  assert.strictEqual(GpaUtils.rawToGrade(82, 'scale_a').letter, 'B-');
  assert.strictEqual(GpaUtils.rawToGrade(82, 'scale_a').gp, 2.70);
  assert.strictEqual(GpaUtils.rawToGrade(80, 'scale_a').letter, 'B-');

  // 79/80 boundary
  assert.strictEqual(GpaUtils.rawToGrade(79, 'scale_a').letter, 'C+');
  assert.strictEqual(GpaUtils.rawToGrade(79, 'scale_a').gp, 2.30);
  assert.strictEqual(GpaUtils.rawToGrade(77, 'scale_a').letter, 'C+');

  // 76/77 boundary
  assert.strictEqual(GpaUtils.rawToGrade(76, 'scale_a').letter, 'C');
  assert.strictEqual(GpaUtils.rawToGrade(76, 'scale_a').gp, 2.00);
  assert.strictEqual(GpaUtils.rawToGrade(73, 'scale_a').letter, 'C');

  // 72/73 boundary
  assert.strictEqual(GpaUtils.rawToGrade(72, 'scale_a').letter, 'C-');
  assert.strictEqual(GpaUtils.rawToGrade(72, 'scale_a').gp, 1.70);
  assert.strictEqual(GpaUtils.rawToGrade(70, 'scale_a').letter, 'C-');

  // 69/70 boundary
  assert.strictEqual(GpaUtils.rawToGrade(69, 'scale_a').letter, 'D+');
  assert.strictEqual(GpaUtils.rawToGrade(69, 'scale_a').gp, 1.30);
  assert.strictEqual(GpaUtils.rawToGrade(67, 'scale_a').letter, 'D+');

  // 66/67 boundary
  assert.strictEqual(GpaUtils.rawToGrade(66, 'scale_a').letter, 'D');
  assert.strictEqual(GpaUtils.rawToGrade(66, 'scale_a').gp, 1.00);
  assert.strictEqual(GpaUtils.rawToGrade(63, 'scale_a').letter, 'D');

  // 62/63 boundary
  assert.strictEqual(GpaUtils.rawToGrade(62, 'scale_a').letter, 'D-');
  assert.strictEqual(GpaUtils.rawToGrade(62, 'scale_a').gp, 0.70);
  assert.strictEqual(GpaUtils.rawToGrade(60, 'scale_a').letter, 'D-');

  // 59/60 boundary
  assert.strictEqual(GpaUtils.rawToGrade(59, 'scale_a').letter, 'F');
  assert.strictEqual(GpaUtils.rawToGrade(59, 'scale_a').gp, 0.00);
  assert.strictEqual(GpaUtils.rawToGrade(59, 'scale_a').fail, true);
  assert.strictEqual(GpaUtils.rawToGrade(0, 'scale_a').letter, 'F');
  assert.strictEqual(GpaUtils.rawToGrade(0, 'scale_a').gp, 0.00);
  assert.strictEqual(GpaUtils.rawToGrade(0, 'scale_a').fail, true);
});

test('Grading scale B (default): boundary marks, rounding, and fail flags', () => {
  const cases = [
    [100,  'A+', 4.00, false],
    [90,   'A+', 4.00, false],
    [89.5, 'A+', 4.00, false], // rounds to 90 -> A+
    [89,   'A',  4.00, false],
    [85,   'A',  4.00, false],
    [84.5, 'A',  4.00, false], // rounds to 85 -> A
    [84,   'A-', 3.75, false],
    [80,   'A-', 3.75, false],
    [79,   'B+', 3.50, false],
    [75,   'B+', 3.50, false],
    [74,   'B',  3.00, false],
    [70,   'B',  3.00, false],
    [69,   'B-', 2.75, false],
    [65,   'B-', 2.75, false],
    [64,   'C+', 2.50, false],
    [60,   'C+', 2.50, false],
    [59,   'C',  2.00, false],
    [50,   'C',  2.00, false],
    [49,   'C-', 1.75, false],
    [45,   'C-', 1.75, false],
    [44,   'D',  1.00, false],
    [40,   'D',  1.00, false],
    [39,   'Fx', 0.00, true],
    [35,   'Fx', 0.00, true],
    [34,   'F',  0.00, true],
    [0,    'F',  0.00, true]
  ];

  for (const [mark, letter, gp, fail] of cases) {
    const res = GpaUtils.rawToGrade(mark);
    assert.strictEqual(res.letter, letter, `mark ${mark} letter`);
    assert.strictEqual(res.gp, gp, `mark ${mark} gp`);
    assert.strictEqual(res.fail, fail, `mark ${mark} fail`);
  }
});

test('Default course components (30/60/10) and course status', () => {
  Storage.clearAllData();
  const c = Storage.addCourse({ name: 'Calculus I', creditHours: 4, semester: 'Fall 2026' });

  assert.strictEqual(c.name, 'Calculus I');
  assert.strictEqual(c.creditHours, 4);
  assert.strictEqual(c.components.length, 3);
  assert.strictEqual(c.components[0].name, 'Mid Exam');
  assert.strictEqual(c.components[0].max, 30);
  assert.strictEqual(c.components[1].name, 'Final Exam');
  assert.strictEqual(c.components[1].max, 60);
  assert.strictEqual(c.components[2].name, 'Class Assessment');
  assert.strictEqual(c.components[2].max, 10);

  // Status with no grades entered
  let status = GpaUtils.courseStatus(c);
  assert.strictEqual(status.earned, 0);
  assert.strictEqual(status.gradedMax, 0);
  assert.strictEqual(status.ungradedMax, 100);
  assert.strictEqual(status.isComplete, false);
  assert.strictEqual(status.grade.isProjected, true);

  // Partial grade: Mid = 27/30 (90%) -> on default scale B this is A+ (4.00); on scale A it is A- (3.70)
  Storage.setComponentScore(c.id, c.components[0].id, 27);
  const updatedCourse = Storage.getCourses().find(item => item.id === c.id);
  status = GpaUtils.courseStatus(updatedCourse);
  assert.strictEqual(status.earned, 27);
  assert.strictEqual(status.gradedMax, 30);
  assert.strictEqual(status.ungradedMax, 70);
  assert.strictEqual(status.bestCaseMark, 97);
  assert.strictEqual(status.worstCaseMark, 27);
  assert.strictEqual(status.projectedMark, 90);
  assert.strictEqual(status.grade.letter, 'A+');
  assert.strictEqual(status.grade.gp, 4.00);
  assert.strictEqual(status.grade.isProjected, true);

  const statusScaleA = GpaUtils.courseStatus(updatedCourse, 'scale_a');
  assert.strictEqual(statusScaleA.grade.letter, 'A-');
  assert.strictEqual(statusScaleA.grade.gp, 3.70);
  assert.strictEqual(statusScaleA.grade.isProjected, true);
});

test('Required on remaining calculation: secured, reachable, unreachable', () => {
  const course = {
    id: 'c1',
    creditHours: 3,
    components: [
      { id: '1', name: 'Mid', max: 30, earned: 28 },
      { id: '2', name: 'Final', max: 60, earned: null },
      { id: '3', name: 'Lab', max: 10, earned: 10 }
    ]
  };

  // Earned so far: 38 out of 40 graded. Remaining: 60 pts.
  // Best case: 38 + 60 = 98.
  // Target 38 (already earned): secured
  const reqSecured = GpaUtils.requiredOnRemaining(course, 38);
  assert.strictEqual(reqSecured.status, 'secured');
  assert.strictEqual(reqSecured.pointsNeeded, 0);

  // Target 93 (A): needs 93 - 38 = 55 points on remaining 60 (91.7%)
  const reqA = GpaUtils.requiredOnRemaining(course, 93);
  assert.strictEqual(reqA.status, 'reachable');
  assert.strictEqual(reqA.pointsNeeded, 55);
  assert.strictEqual(reqA.percentNeeded, 91.7);

  // Target 99: best case is 98 -> unreachable
  const reqUnreachable = GpaUtils.requiredOnRemaining(course, 99);
  assert.strictEqual(reqUnreachable.status, 'unreachable');
  assert.strictEqual(reqUnreachable.pointsNeeded, 61);
  assert.strictEqual(reqUnreachable.percentNeeded, null);
});

test('Weighted semester and cumulative GPA calculation', () => {
  const courses = [
    // Course 1: 4 credits, Grade A (4.0)
    {
      id: 'c1',
      name: 'Algorithms',
      creditHours: 4,
      semester: 'Sem 1',
      finalized: true,
      components: [{ id: '1', max: 100, earned: 95 }]
    },
    // Course 2: 3 credits, Grade B (3.0)
    {
      id: 'c2',
      name: 'Databases',
      creditHours: 3,
      semester: 'Sem 1',
      finalized: true,
      components: [{ id: '1', max: 100, earned: 84 }]
    },
    // Course 3: 3 credits, in progress (Projected A 4.0)
    {
      id: 'c3',
      name: 'AI',
      creditHours: 3,
      semester: 'Sem 2',
      finalized: false,
      components: [
        { id: '1', max: 50, earned: 48 }, // 96%
        { id: '2', max: 50, earned: null }
      ]
    }
  ];

  // Default: only finalized or complete courses count (on scale_a)
  // c1: 4 * 4.0 = 16. c2: 3 * 3.0 = 9. Total quality = 25, credits = 7.
  // GPA = 25 / 7 = 3.5714 -> 3.57
  const defaultRes = GpaUtils.cgpa(courses, { includeProjected: false, defaultScaleId: 'scale_a' });
  assert.strictEqual(defaultRes.totalCredits, 7);
  assert.strictEqual(defaultRes.gpa, 3.57);

  // With includeProjected: true (on scale_a)
  // c3 counts: 3 * 4.0 = 12 quality points, 3 credits.
  // Total quality = 37, total credits = 10. GPA = 3.70
  const projRes = GpaUtils.cgpa(courses, { includeProjected: true, defaultScaleId: 'scale_a' });
  assert.strictEqual(projRes.totalCredits, 10);
  assert.strictEqual(projRes.gpa, 3.70);

  // On scale_b: c1 (95 -> A+ 4.00, 4cr = 16), c2 (84 -> A- 3.75, 3cr = 11.25)
  // Total = 27.25 / 7 = 3.8928 -> 3.89
  const scaleBRes = GpaUtils.cgpa(courses, { includeProjected: false, defaultScaleId: 'scale_b' });
  assert.strictEqual(scaleBRes.totalCredits, 7);
  assert.strictEqual(scaleBRes.gpa, 3.89);

  // Empty list returns 0 safely without NaN
  const emptyRes = GpaUtils.cgpa([]);
  assert.strictEqual(emptyRes.gpa, 0);
  assert.strictEqual(emptyRes.totalCredits, 0);
  assert.strictEqual(isNaN(emptyRes.gpa), false);

  // F courses lower GPA (explicit scale_a)
  const coursesWithF = [
    {
      id: 'c1',
      creditHours: 3,
      finalized: true,
      components: [{ id: '1', max: 100, earned: 95 }] // A = 4.0
    },
    {
      id: 'c2',
      creditHours: 3,
      finalized: true,
      components: [{ id: '1', max: 100, earned: 50 }] // F = 0.0 on scale_a
    }
  ];
  const fRes = GpaUtils.cgpa(coursesWithF, { defaultScaleId: 'scale_a' });
  // (3 * 4 + 3 * 0) / 6 = 2.00
  assert.strictEqual(fRes.gpa, 2.00);
});

test('XP anti-farming & semester bonus', () => {
  Storage.clearAllData();
  Storage.updateSetting('gpa_scale', 'scale_a');

  const c = Storage.addCourse({
    name: 'Operating Systems',
    creditHours: 3,
    semester: 'Year 1 - Sem 1',
    components: [
      { id: '1', name: 'Final', max: 100, earned: 85 } // B (3.00 -> ratio 0.75 -> 90 XP)
    ]
  });

  // Complete course awarded B (90 XP) + Semester completion bonus (GPA 3.0 -> +250 XP)
  const xpFirst = Achievements.awardGpaXP(c, null);
  assert.strictEqual(xpFirst, 340); // 90 + 250

  const storedCourse = Storage.getCourses().find(item => item.id === c.id);
  assert.strictEqual(storedCourse.xpAwarded, 90);

  // Editing course downward (B to C): should award 0 XP
  Storage.setComponentScore(c.id, '1', 75); // C (2.00 -> ratio 0.5 -> 45 XP)
  const downgradedCourse = Storage.getCourses().find(item => item.id === c.id);
  const xpDown = Achievements.awardGpaXP(downgradedCourse, 3.0);
  assert.strictEqual(xpDown, 0);

  // Editing course upward (to A = 4.00 -> ratio 1.00 -> 150 XP): should award only difference (150 - 90 = 60 XP)
  Storage.setComponentScore(c.id, '1', 95); // A (150 XP)
  const upgradedCourse = Storage.getCourses().find(item => item.id === c.id);
  const xpUp = Achievements.awardGpaXP(upgradedCourse, 2.0);
  // Also upgrades semester GPA to 4.0 (>= 3.7), triggering the +400 semester bonus
  assert.strictEqual(xpUp, 460); // 60 + 400
  const finalizedOS = Storage.getCourses().find(item => item.id === c.id);
  assert.strictEqual(finalizedOS.xpAwarded, 150);

  // Re-awarding same course again: 0 XP
  const xpAgain = Achievements.awardGpaXP(finalizedOS, 4.0);
  assert.strictEqual(xpAgain, 0);
});

test('Security & importData validation', () => {
  Storage.clearAllData();

  const maliciousData = {
    goals: {
      target_gpa: 9999, // Should clamp to 4.0
      __proto__: { polluted: true }
    },
    settings: {
      pinned_nav_items: ['gpa', '<script>alert(1)</script>', 'malicious']
    },
    courses: [
      {
        id: 'bad id with spaces & <tags>', // Invalid ID format
        name: 'A'.repeat(500), // Needs truncation to 200
        semester: 'B'.repeat(300), // Needs truncation to 100
        creditHours: 999, // Needs clamp to 12
        components: Array(50).fill(null).map((_, i) => ({
          id: `c_${i}`,
          name: 'Comp ' + i,
          max: 100,
          earned: 150 // Clamped to max 100
        }))
      }
    ]
  };

  const success = Storage.importData(maliciousData);
  assert.strictEqual(success, true);

  // Check target_gpa clamped to 4
  const goals = Storage.getGoals();
  assert.strictEqual(goals.target_gpa, 4);
  assert.strictEqual(Object.prototype.polluted, undefined);

  // Check pinned nav sanitized
  const settings = Storage.getSettings();
  assert.deepStrictEqual(settings.pinned_nav_items, ['gpa']);

  // Check courses sanitization
  const courses = Storage.getCourses();
  assert.strictEqual(courses.length, 1);
  const course = courses[0];

  // ID was neutralized / regenerated
  assert.ok(/^[a-zA-Z0-9_\-]+$/.test(course.id));
  assert.strictEqual(course.name.length, 200);
  assert.strictEqual(course.semester.length, 100);
  assert.strictEqual(course.creditHours, 12);
  assert.strictEqual(course.components.length, 20); // Capped at 20 components
  assert.strictEqual(course.components[0].earned, 100); // Clamped to max
});

test('Export, clearAllData, and import round-trip', () => {
  Storage.clearAllData();

  Storage.addCourse({
    name: 'Software Engineering',
    creditHours: 3,
    semester: 'Year 2 - Sem 2',
    subject: 'Computer Science',
    components: [
      { name: 'Mid', max: 30, earned: 25 },
      { name: 'Final', max: 70, earned: 65 }
    ]
  });

  const exported = Storage.exportData();
  assert.strictEqual(Array.isArray(exported.courses), true);
  assert.strictEqual(exported.courses.length, 1);
  assert.strictEqual(exported.courses[0].name, 'Software Engineering');

  Storage.clearAllData();
  assert.strictEqual(Storage.getCourses().length, 0);

  const importResult = Storage.importData(exported);
  assert.strictEqual(importResult, true);

  const restoredCourses = Storage.getCourses();
  assert.strictEqual(restoredCourses.length, 1);
  assert.strictEqual(restoredCourses[0].name, 'Software Engineering');
  assert.strictEqual(restoredCourses[0].components.length, 2);
  assert.strictEqual(restoredCourses[0].components[0].earned, 25);
});

test('Course card expanded state persistence and helpers do not affect GPA calculations', () => {
  Storage.clearAllData();
  const c1 = Storage.addCourse({
    name: 'Intro to Algorithms',
    creditHours: 4,
    semester: 'Fall 2026',
    components: [
      { id: 'mid', name: 'Midterm', max: 40, earned: 38 },
      { id: 'fin', name: 'Final', max: 60, earned: 56 }
    ]
  });

  const c2 = Storage.addCourse({
    name: 'Operating Systems',
    creditHours: 3,
    semester: 'Fall 2026',
    components: [
      { id: 'p1', name: 'Project', max: 50, earned: 45 },
      { id: 'ex', name: 'Exam', max: 50, earned: null }
    ]
  });

  const coursesBefore = Storage.getCourses();
  const cgpaBefore = GpaUtils.cgpa(coursesBefore, { includeProjected: true });
  const semGpaBefore = GpaUtils.semesterGpa(coursesBefore, { includeProjected: true });
  const status1Before = GpaUtils.courseStatus(coursesBefore[0]);

  // Test expanded state helpers
  assert.strictEqual(Gpa.isCourseExpanded(c1.id), false); // Storage.addCourse alone does not touch expandedCourseIds (UI openCourseModal does)
  Gpa.setCourseExpanded(c1.id, true);
  assert.strictEqual(Gpa.isCourseExpanded(c1.id), true);

  Gpa.setCourseExpanded(c2.id, true);
  assert.strictEqual(Gpa.isCourseExpanded(c2.id), true);

  Gpa.setCourseExpanded(c1.id, false);
  assert.strictEqual(Gpa.isCourseExpanded(c1.id), false);
  assert.strictEqual(Gpa.isCourseExpanded(c2.id), true);

  Gpa.toggleCourse(c2.id);
  assert.strictEqual(Gpa.isCourseExpanded(c2.id), false);

  // Expanded state saved in sessionStorage
  const storedExpanded = JSON.parse(sandbox.sessionStorage.getItem('studyflow_gpa_expanded') || '[]');
  assert.deepStrictEqual(storedExpanded, []);

  Gpa.setCourseExpanded(c1.id, true);
  const storedExpandedAfter = JSON.parse(sandbox.sessionStorage.getItem('studyflow_gpa_expanded') || '[]');
  assert.deepStrictEqual(storedExpandedAfter, [c1.id]);

  // Assert calculations remain invariant to card expanded/collapsed state
  const coursesAfter = Storage.getCourses();
  const cgpaAfter = GpaUtils.cgpa(coursesAfter, { includeProjected: true });
  const semGpaAfter = GpaUtils.semesterGpa(coursesAfter, { includeProjected: true });
  const status1After = GpaUtils.courseStatus(coursesAfter[0]);

  assert.strictEqual(cgpaBefore.gpa, cgpaAfter.gpa);
  assert.strictEqual(cgpaBefore.totalCredits, cgpaAfter.totalCredits);
  assert.strictEqual(semGpaBefore.gpa, semGpaAfter.gpa);
  assert.strictEqual(status1Before.earned, status1After.earned);
  assert.strictEqual(status1Before.grade.letter, status1After.grade.letter);
});

test('Scale override and global scale change behavior', () => {
  Storage.clearAllData();
  Storage.updateSetting('gpa_scale', 'scale_b');

  // Course with no override (follows global default)
  const cDefault = Storage.addCourse({
    name: 'Physics',
    creditHours: 3,
    semester: 'Sem 1',
    finalized: true,
    components: [{ id: '1', name: 'Total', max: 100, earned: 85 }]
  });
  // Course with explicit scale_a override
  const cOverride = Storage.addCourse({
    name: 'Chemistry',
    creditHours: 3,
    semester: 'Sem 1',
    finalized: true,
    scaleId: 'scale_a',
    components: [{ id: '1', name: 'Total', max: 100, earned: 85 }]
  });

  // Under global scale_b: Physics = A (4.00), Chemistry = B (3.00)
  assert.strictEqual(GpaUtils.courseStatus(cDefault, Storage.getGpaScale()).grade.letter, 'A');
  assert.strictEqual(GpaUtils.courseStatus(cDefault, Storage.getGpaScale()).grade.gp, 4.00);
  assert.strictEqual(GpaUtils.courseStatus(cOverride, Storage.getGpaScale()).grade.letter, 'B');
  assert.strictEqual(GpaUtils.courseStatus(cOverride, Storage.getGpaScale()).grade.gp, 3.00);

  // Switch global scale to scale_a: Physics re-grades to B (3.00); Chemistry stays B (3.00)
  Storage.updateSetting('gpa_scale', 'scale_a');
  assert.strictEqual(GpaUtils.courseStatus(cDefault, Storage.getGpaScale()).grade.letter, 'B');
  assert.strictEqual(GpaUtils.courseStatus(cDefault, Storage.getGpaScale()).grade.gp, 3.00);

  // Now override Chemistry to scale_b and switch global to scale_a: only Physics follows global
  Storage.updateCourse(cOverride.id, { scaleId: 'scale_b' });
  const refreshedOverride = Storage.getCourses().find(c => c.id === cOverride.id);
  assert.strictEqual(GpaUtils.courseStatus(cDefault, Storage.getGpaScale()).grade.letter, 'B');
  assert.strictEqual(GpaUtils.courseStatus(refreshedOverride, Storage.getGpaScale()).grade.letter, 'A');
  assert.strictEqual(GpaUtils.courseStatus(refreshedOverride, Storage.getGpaScale()).grade.gp, 4.00);
});

test('Fx and F both give 0.00 and fail=true in CGPA on scale B', () => {
  const courses = [
    { id: 'c1', creditHours: 3, finalized: true, components: [{ id: '1', max: 100, earned: 36 }] }, // Fx -> 0.00 fail
    { id: 'c2', creditHours: 3, finalized: true, components: [{ id: '1', max: 100, earned: 20 }] }, // F -> 0.00 fail
    { id: 'c3', creditHours: 3, finalized: true, components: [{ id: '1', max: 100, earned: 90 }] }  // A+ -> 4.00
  ];
  const s1 = GpaUtils.courseStatus(courses[0], 'scale_b');
  const s2 = GpaUtils.courseStatus(courses[1], 'scale_b');
  assert.strictEqual(s1.grade.letter, 'Fx');
  assert.strictEqual(s1.grade.gp, 0.00);
  assert.strictEqual(s1.grade.fail, true);
  assert.strictEqual(s2.grade.letter, 'F');
  assert.strictEqual(s2.grade.gp, 0.00);
  assert.strictEqual(s2.grade.fail, true);

  // (3*0 + 3*0 + 3*4) / 9 = 1.333... -> 1.33
  const res = GpaUtils.cgpa(courses, { defaultScaleId: 'scale_b' });
  assert.strictEqual(res.gpa, 1.33);
});

test('requiredOnRemaining on scale B (B+ from 52 earned of 70 graded)', () => {
  const course = {
    id: 'c1',
    creditHours: 3,
    scaleId: 'scale_b',
    components: [
      { id: '1', name: 'Coursework', max: 70, earned: 52 },
      { id: '2', name: 'Final', max: 30, earned: null }
    ]
  };
  const bPlusRow = GpaUtils.getScaleRows('scale_b').find(r => r.letter === 'B+');
  assert.strictEqual(bPlusRow.min, 75);
  const req = GpaUtils.requiredOnRemaining(course, bPlusRow.min, 'scale_b');
  assert.strictEqual(req.status, 'reachable');
  assert.strictEqual(req.pointsNeeded, 23); // 75 - 52
  assert.strictEqual(req.percentNeeded, 76.7); // (23 / 30) * 100 = 76.666 -> 76.7

  // Target row lookup: lowest-min row with gp >= target_gpa
  assert.strictEqual(GpaUtils.getTargetRow(4.00, 'scale_b').letter, 'A'); // A (85) and A+ (90) both 4.00 -> lowest min is A
  assert.strictEqual(GpaUtils.getTargetRow(3.50, 'scale_b').letter, 'B+');
  assert.strictEqual(GpaUtils.getTargetRow(3.10, 'scale_b').letter, 'B+');
});

test('One-time migration keeps existing users on scale_a and new users on scale_b', () => {
  // Case 1: existing courses, no gpa_scale in settings -> migrates to scale_a
  Storage.clearAllData();
  mockLocalStorage.setItem(Storage.KEYS.COURSES, JSON.stringify([
    { id: 'old_1', name: 'Legacy Course', creditHours: 3, components: [{ id: '1', name: 'Final', max: 100, earned: 85 }] }
  ]));
  mockLocalStorage.setItem(Storage.KEYS.SETTINGS, JSON.stringify({ work_duration: 25 }));
  mockLocalStorage.removeItem(Storage.KEYS.GPA_SCALE_MIGRATED);
  assert.strictEqual(Storage.migrateGpaScale(), 'scale_a');
  assert.strictEqual(Storage.getGpaScale(), 'scale_a');

  // Case 2: no courses, no gpa_scale in settings -> defaults to scale_b
  Storage.clearAllData();
  mockLocalStorage.removeItem(Storage.KEYS.GPA_SCALE_MIGRATED);
  assert.strictEqual(Storage.migrateGpaScale(), 'scale_b');
  assert.strictEqual(Storage.getGpaScale(), 'scale_b');
});

test('importData rejects unknown gpa_scale and course.scaleId', () => {
  Storage.clearAllData();
  const ok = Storage.importData({
    settings: { gpa_scale: 'bogus_scale' },
    courses: [
      {
        id: 'c_bad',
        name: 'Bad Scale Course',
        creditHours: 3,
        scaleId: 'invalid_preset',
        components: [{ id: '1', name: 'Final', max: 100, earned: 80 }]
      },
      {
        id: 'c_good',
        name: 'Good Scale Course',
        creditHours: 3,
        scaleId: 'scale_a',
        components: [{ id: '1', name: 'Final', max: 100, earned: 80 }]
      }
    ]
  });
  assert.strictEqual(ok, true);
  assert.strictEqual(Storage.getSettings().gpa_scale, 'scale_b');
  assert.strictEqual(Storage.updateSetting('gpa_scale', 'unknown_id'), false);
  const courses = Storage.getCourses();
  assert.strictEqual(courses.find(c => c.id === 'c_bad').scaleId, null);
  assert.strictEqual(courses.find(c => c.id === 'c_good').scaleId, 'scale_a');
});

test('XP maps by gp ratio and switching global scale awards no XP', () => {
  Storage.clearAllData();
  Storage.updateSetting('gpa_scale', 'scale_a');
  const c = Storage.addCourse({
    name: 'Discrete Math',
    creditHours: 3,
    semester: 'Sem X',
    components: [{ id: '1', name: 'Final', max: 100, earned: 85 }] // scale_a: B (3.00 -> 90 XP) + sem bonus 250 XP
  });
  const firstAward = Achievements.awardGpaXP(c, null);
  assert.strictEqual(firstAward, 340);
  const xpAfterFirst = Storage.getXPState().totalXP;

  // Switching global scale to scale_b re-grades 85 to A (4.00) on display,
  // but calling updateSetting + Gpa.render does NOT award or remove XP.
  Storage.updateSetting('gpa_scale', 'scale_b');
  Gpa.render();
  assert.strictEqual(Storage.getXPState().totalXP, xpAfterFirst);
});

test('Export, clearAllData, and import round-trip preserves settings.gpa_scale and course.scaleId', () => {
  Storage.clearAllData();
  Storage.updateSetting('gpa_scale', 'scale_a');
  Storage.addCourse({
    name: 'Networks',
    creditHours: 3,
    semester: 'Year 3 - Sem 1',
    scaleId: 'scale_b',
    components: [{ name: 'Final', max: 100, earned: 88 }]
  });
  Storage.addCourse({
    name: 'Compilers',
    creditHours: 3,
    semester: 'Year 3 - Sem 1',
    scaleId: null,
    components: [{ name: 'Final', max: 100, earned: 88 }]
  });

  const exported = Storage.exportData();
  assert.strictEqual(exported.settings.gpa_scale, 'scale_a');
  assert.strictEqual(exported.courses.find(c => c.name === 'Networks').scaleId, 'scale_b');
  assert.strictEqual(exported.courses.find(c => c.name === 'Compilers').scaleId, null);

  Storage.clearAllData();
  Storage.importData(exported);
  assert.strictEqual(Storage.getSettings().gpa_scale, 'scale_a');
  const restored = Storage.getCourses();
  assert.strictEqual(restored.find(c => c.name === 'Networks').scaleId, 'scale_b');
  assert.strictEqual(restored.find(c => c.name === 'Compilers').scaleId, null);
});
