const fs = require('fs');
const path = require('path');

// Mock localStorage & sessionStorage
const localStorageStore = {};
const localStorageMock = {
  getItem: (key) => localStorageStore[key] || null,
  setItem: (key, value) => { localStorageStore[key] = value.toString(); },
  removeItem: (key) => { delete localStorageStore[key]; },
  clear: () => { Object.keys(localStorageStore).forEach(key => delete localStorageStore[key]); }
};

const sessionStorageMock = {
  getItem: () => null,
  setItem: () => {}
};

global.localStorage = localStorageMock;
global.sessionStorage = sessionStorageMock;
global.window = {
  sessionStorage: sessionStorageMock,
  localStorage: localStorageMock,
  addEventListener: function() {},
  dispatchEvent: function() {},
  CustomEvent: function() {}
};

const storageCode = fs.readFileSync(path.join(__dirname, '../js/storage.js'), 'utf8');
eval(storageCode);
const Storage = global.window.Storage;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function addDays(dateStr, delta) {
  const d = Storage.parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return Storage.formatDate(d);
}

function runTests() {
  console.log('Running Repeating Carryover & End Date Tests...');

  // Test 1: Missed repeating task carries over to subsequent days until marked done
  (function testCarryoverUntilDone() {
    console.log('Test 1: Carryover when missed, cleared when done, returns on next scheduled day');
    Storage.clearAllData();

    // Monday 2026-12-28 (day 1), repeat on Mon (1) and Thu (4)
    const mon = '2026-12-28';
    const tue = '2026-12-29';
    const wed = '2026-12-30';
    const thu = '2026-12-31';

    const task = Storage.addTask({
      title: 'Review Algorithms',
      type: 'repeating',
      repeatDays: [1, 4],
      startDate: mon
    });

    // Monday: scheduled day, not done
    let statusMon = Storage.getRepeatingTaskStatusOnDate(task, mon);
    assert(statusMon.active === true && statusMon.isScheduledDay === true && statusMon.isOverdue === false,
      'Monday should be active & scheduled');

    // Missed Monday -> Tuesday should carry over as overdue
    let statusTue = Storage.getRepeatingTaskStatusOnDate(task, tue);
    assert(statusTue.active === true && statusTue.isScheduledDay === false && statusTue.isOverdue === true,
      'Tuesday should carry over missed Monday task as overdue');

    // Still missed on Tuesday -> Wednesday should still carry over
    let statusWed = Storage.getRepeatingTaskStatusOnDate(task, wed);
    assert(statusWed.active === true && statusWed.isOverdue === true,
      'Wednesday should still carry over if not done on Tuesday');

    // Mark done on Tuesday
    Storage.setRepeatingTaskCompletedOnDate(task.id, tue, true);

    // On Tuesday, it is now completedOnDate
    statusTue = Storage.getRepeatingTaskStatusOnDate(task, tue);
    assert(statusTue.completedOnDate === true && statusTue.isOverdue === false,
      'Tuesday should be marked completedOnDate');

    // On Wednesday, since Monday was caught up on Tuesday, it should NOT appear
    statusWed = Storage.getRepeatingTaskStatusOnDate(task, wed);
    assert(statusWed.active === false && statusWed.isOverdue === false,
      'Wednesday should NOT appear after catching up on Tuesday');

    // On Thursday (next scheduled repeat day), it SHOULD appear again
    let statusThu = Storage.getRepeatingTaskStatusOnDate(task, thu);
    assert(statusThu.active === true && statusThu.isScheduledDay === true && statusThu.isOverdue === false && statusThu.completedOnDate === false,
      'Thursday should appear on the next scheduled repeat day');

    console.log('  Passed: Carryover and next-scheduled-day behavior works as expected.');
  })();

  // Test 2: Task completed on its scheduled day does not appear on off-days, returns on next scheduled day
  (function testCompletedOnScheduledDay() {
    console.log('Test 2: Completed on scheduled day');
    Storage.clearAllData();

    const mon = '2026-12-28';
    const tue = '2026-12-29';
    const thu = '2026-12-31';

    const task = Storage.addTask({
      title: 'Flashcards',
      type: 'repeating',
      repeatDays: [1, 4],
      startDate: mon
    });

    Storage.setRepeatingTaskCompletedOnDate(task.id, mon, true);

    const statusTue = Storage.getRepeatingTaskStatusOnDate(task, tue);
    assert(statusTue.active === false, 'Tuesday should not show task completed on Monday');

    const statusThu = Storage.getRepeatingTaskStatusOnDate(task, thu);
    assert(statusThu.active === true && statusThu.isScheduledDay === true, 'Thursday should show task again');

    console.log('  Passed: Completed on scheduled day waits until next scheduled day.');
  })();

  // Test 3: End date stops repeating tasks after repeatEndDate
  (function testEndDateCutoff() {
    console.log('Test 3: End date cutoff');
    Storage.clearAllData();

    const mon = '2026-12-28';
    const thu = '2026-12-31';
    const nextMon = '2027-01-04';

    const task = Storage.addTask({
      title: 'Exam Prep',
      type: 'repeating',
      repeatDays: [1, 4],
      startDate: mon,
      repeatEndDate: thu
    });

    // Scheduled on Mon & Thu (up to and including repeatEndDate)
    assert(Storage.getTasksByDate(mon).some(t => t.id === task.id), 'Should appear on startDate Mon');
    assert(Storage.getTasksByDate(thu).some(t => t.id === task.id), 'Should appear on repeatEndDate Thu');

    // After repeatEndDate -> should NOT appear
    assert(!Storage.getTasksByDate(nextMon).some(t => t.id === task.id), 'Should NOT appear after repeatEndDate in getTasksByDate');
    const statusAfter = Storage.getRepeatingTaskStatusOnDate(task, nextMon);
    assert(statusAfter.active === false, 'Should NOT be active after repeatEndDate');

    // Before startDate -> should NOT appear
    const prevThu = addDays(mon, -4);
    assert(!Storage.getTasksByDate(prevThu).some(t => t.id === task.id), 'Should NOT appear before startDate');

    console.log('  Passed: startDate and repeatEndDate bounds are respected.');
  })();

  // Test 4: getTodayTasks includes carried-over repeating task with _isOverdue
  (function testGetTodayTasksCarryover() {
    console.log('Test 4: getTodayTasks carryover integration');
    Storage.clearAllData();

    const today = new Date();
    const todayStr = Storage.formatDate(today);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = Storage.formatDate(yesterday);

    // Repeat ONLY on yesterday's day of week, started yesterday
    const task = Storage.addTask({
      title: 'Yesterday Repeat',
      type: 'repeating',
      repeatDays: [yesterday.getDay()],
      startDate: yesterdayStr
    });

    let todayTasks = Storage.getTodayTasks();
    const carried = todayTasks.find(t => t.id === task.id);
    assert(carried && carried._isOverdue === true, 'Yesterday missed repeating task should appear in getTodayTasks with _isOverdue=true');

    // Mark it done today
    Storage.completeTask(task.id);
    todayTasks = Storage.getTodayTasks();
    assert(!todayTasks.some(t => t.id === task.id), 'Once marked done today, it should no longer be pending in getTodayTasks');

    console.log('  Passed: getTodayTasks surfaces carried-over repeating tasks and clears them when done.');
  })();

  // Test 5: Export/Import preserves repeatEndDate
  (function testExportImportEndDate() {
    console.log('Test 5: Export/Import preserves repeatEndDate');
    Storage.clearAllData();

    const task = Storage.addTask({
      title: 'Bounded Repeat',
      type: 'repeating',
      repeatDays: [1, 3, 5],
      startDate: '2026-12-01',
      repeatEndDate: '2026-12-31'
    });

    const exported = Storage.exportData();
    Storage.clearAllData();
    Storage.importData(exported);

    const imported = Storage.getTaskById(task.id);
    assert(imported && imported.repeatEndDate === '2026-12-31', 'Imported task should preserve repeatEndDate');

    console.log('  Passed: Export/Import preserves repeatEndDate.');
  })();

  console.log('\nAll Repeating Carryover & End Date tests passed successfully!');
}

try {
  runTests();
} catch (e) {
  console.error('\nTest failed!');
  console.error(e.stack || e.message);
  process.exit(1);
}
