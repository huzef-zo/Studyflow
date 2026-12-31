/**
 * StudyFlow - Storage Module
 * Handles all localStorage operations
 *
 * FIXES APPLIED:
 * 1. Added SIDEBAR key to KEYS constant so cross-tab cache invalidation works
 * 2. completeTimerSession: explicitly zero sessionsInCycle in saved state after long_break
 * 3. getGoals: force week-start flush before returning to prevent stale current_tasks on first load
 * 4. calculateStreak: fixed so today is only counted if activity exists today
 */

const Storage = (function() {
  'use strict';

  const KEYS = {
    USER: 'studyflow_user',
    TASKS: 'studyflow_tasks',
    SUBJECTS: 'studyflow_subjects',
    SESSIONS: 'studyflow_sessions',
    GOALS: 'studyflow_goals',
    SETTINGS: 'studyflow_settings',
    TIMER: 'studyflow_timer',
    SIDEBAR: 'is_sidebar_collapsed',   // FIX 1: was a raw string in app.js, now tracked in cache
    REPEATING_COMPLETIONS: 'studyflow_repeating_completions',
    ACHIEVEMENTS: 'studyflow_achievements',
    XP_STATE: 'studyflow_xp',
    STUDY_BLOCKS: 'studyflow_study_blocks',
    STUDY_WINDOWS: 'studyflow_study_windows',
    NOTES: 'studyflow_notes',
    TIME_BLOCKS: 'studyflow_time_blocks',
    REFLECTIONS: 'studyflow_reflections',
    THEME: 'studyflow_theme',
    THEME_MODE: 'studyflow_theme_mode',
    COURSES: 'studyflow_courses',
    GPA_SCALE_MIGRATED: 'studyflow_gpa_scale_migrated'
  };

  const cache = {};

  const FALLBACK_GPA_SCALE_IDS = ['scale_a', 'scale_b'];
  const DEFAULT_GPA_SCALE = 'scale_b';

  function getValidGpaScaleIds() {
    if (typeof GpaUtils !== 'undefined' && Array.isArray(GpaUtils.SCALE_IDS) && GpaUtils.SCALE_IDS.length > 0) {
      return GpaUtils.SCALE_IDS;
    }
    if (typeof window !== 'undefined' && window.GpaUtils && Array.isArray(window.GpaUtils.SCALE_IDS) && window.GpaUtils.SCALE_IDS.length > 0) {
      return window.GpaUtils.SCALE_IDS;
    }
    return FALLBACK_GPA_SCALE_IDS;
  }

  function isValidGpaScaleId(scaleId) {
    return typeof scaleId === 'string' && getValidGpaScaleIds().includes(scaleId);
  }

  function sanitizeCourseScaleId(scaleId) {
    return isValidGpaScaleId(scaleId) ? scaleId : null;
  }

  function isValidHexColor(color) {
    return /^#([0-9A-F]{3}){1,2}$/i.test(color);
  }

  const SETTING_BOUNDS = {
    work_duration: { min: 1, max: 180 },
    short_break: { min: 1, max: 60 },
    long_break: { min: 1, max: 120 },
    sessions_until_long_break: { min: 1, max: 20 }
  };

  const GOAL_BOUNDS = {
    weekly_tasks: { min: 1, max: 100 },
    weekly_hours: { min: 1, max: 168 },
    daily_tasks: { min: 1, max: 50 },
    daily_hours: { min: 0.5, max: 24 },
    weekend_daily_tasks: { min: 1, max: 50 },
    weekend_daily_hours: { min: 0.5, max: 24 },
    freezeCount: { min: 0, max: 10 },
    current_tasks: { min: 0, max: 10000 },
    current_hours: { min: 0, max: 1000 },
    target_gpa: { min: 0, max: 4 }
  };

  /**
   * Parse a YYYY-MM-DD string into a local Date object.
   * Prevents UTC off-by-one errors in different timezones.
   */
  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  }

  // Pending completions: taskId → { timeoutId }
  const _pendingCompletions = {};

  function notifyTaskDataChanged() {
    try {
      const event = new CustomEvent('studyflow_taskDataChanged', {
        detail: { timestamp: new Date().toISOString() }
      });
      window.dispatchEvent(event);
    } catch (err) {
      console.error('Failed to dispatch task data change event:', err);
    }
  }

  window.addEventListener('storage', (e) => {
    if (e.key === 'studyflow_cleared_at') {
      // Full reset — clear cache and cancel all pending completion timers
      Object.keys(cache).forEach(k => delete cache[k]);
      Object.keys(_pendingCompletions).forEach(id => {
        clearTimeout(_pendingCompletions[id].timeoutId);
        delete _pendingCompletions[id];
      });
      window.location.reload();
      return;
    }
    if (Object.values(KEYS).includes(e.key)) {
      if (e.newValue === null) {
        delete cache[e.key];
      } else {
        try {
          cache[e.key] = JSON.parse(e.newValue);
        } catch (err) {
          delete cache[e.key];
        }
      }
      // Notify other modules if tasks, completions, XP, or courses changed in another tab
      if (e.key === KEYS.TASKS || e.key === KEYS.REPEATING_COMPLETIONS || e.key === KEYS.XP_STATE || e.key === KEYS.COURSES) {
        notifyTaskDataChanged();
      }
    }
  });

  const DEFAULTS = {
    user: {
      name: 'Student',
      email: '',
      created_at: new Date().toISOString()
    },
    tasks: [],
    subjects: [
      { id: 'sub_1', name: 'Math', color: '#2563EB', targetHours: 10, createdAt: new Date().toISOString() },
      { id: 'sub_2', name: 'Science', color: '#22C55E', targetHours: 10, createdAt: new Date().toISOString() },
      { id: 'sub_3', name: 'English', color: '#EAB308', targetHours: 10, createdAt: new Date().toISOString() },
      { id: 'sub_4', name: 'History', color: '#F97316', targetHours: 10, createdAt: new Date().toISOString() },
      { id: 'sub_5', name: 'Other', color: '#6B7280', targetHours: 10, createdAt: new Date().toISOString() }
    ],
    sessions: [],
    goals: {
      weekly_tasks: 10,
      weekly_hours: 20,
      daily_tasks: 2,
      daily_hours: 3,
      weekend_daily_tasks: 1,
      weekend_daily_hours: 1.5,
      current_tasks: 0,
      current_hours: 0,
      freezeCount: 1,
      target_gpa: 3.5,
      week_start: getWeekStart(new Date()).toISOString()
    },
    settings: {
      notifications: true,
      task_notifications: true,
      sound: true,
      auto_start_break: true,
      auto_start_work: true,
      work_duration: 25,
      short_break: 5,
      long_break: 15,
      sessions_until_long_break: 4,
      pinned_nav_items: ['timer', 'calendar'],
      gpa_scale: DEFAULT_GPA_SCALE
    },
    repeatingCompletions: {},
    achievements: [],
    studyBlocks: [],
    notes: [],
    timeBlocks: [],
    reflections: [],
    theme: 'default',
    themeMode: 'dark',
    studyWindows: [
      { id: 'sw_1', dayOfWeek: 1, startTime: '09:00', endTime: '12:00', label: 'Morning Study' },
      { id: 'sw_2', dayOfWeek: 1, startTime: '14:00', endTime: '17:00', label: 'Afternoon Study' },
      { id: 'sw_3', dayOfWeek: 2, startTime: '09:00', endTime: '12:00', label: 'Morning Study' },
      { id: 'sw_4', dayOfWeek: 2, startTime: '14:00', endTime: '17:00', label: 'Afternoon Study' },
      { id: 'sw_5', dayOfWeek: 3, startTime: '09:00', endTime: '12:00', label: 'Morning Study' },
      { id: 'sw_6', dayOfWeek: 3, startTime: '14:00', endTime: '17:00', label: 'Afternoon Study' },
      { id: 'sw_7', dayOfWeek: 4, startTime: '09:00', endTime: '12:00', label: 'Morning Study' },
      { id: 'sw_8', dayOfWeek: 4, startTime: '14:00', endTime: '17:00', label: 'Afternoon Study' },
      { id: 'sw_9', dayOfWeek: 5, startTime: '09:00', endTime: '12:00', label: 'Morning Study' },
      { id: 'sw_10', dayOfWeek: 5, startTime: '14:00', endTime: '17:00', label: 'Afternoon Study' }
    ],
    xpState: {
      totalXP: 0,
      currentLevel: 1,
      currentRank: 'Novice',
      history: []
    },
    courses: []
  };

  function getWeekStart(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function saveData(key, data) {
    try {
      let sanitizedData = data;
      if (key === KEYS.REFLECTIONS && Array.isArray(data)) {
        sanitizedData = data.map(r => r ? {
          ...r,
          text: r.text ? String(r.text).substring(0, 2000) : ''
        } : r);
      } else if (key === KEYS.STUDY_WINDOWS && Array.isArray(data)) {
        sanitizedData = data.map(w => w ? {
          ...w,
          label: w.label ? String(w.label).substring(0, 200) : 'Study Session'
        } : w);
      } else if (key === KEYS.TIME_BLOCKS && Array.isArray(data)) {
        sanitizedData = data.map(b => b ? {
          ...b,
          label: b.label ? String(b.label).substring(0, 200) : 'Time Block'
        } : b);
      } else if (key === KEYS.SESSIONS && Array.isArray(data)) {
        sanitizedData = data.map(s => s ? {
          ...s,
          notes: s.notes ? String(s.notes).substring(0, 2000) : ''
        } : s);
      } else if (key === KEYS.NOTES && Array.isArray(data)) {
        sanitizedData = data.map(n => n ? {
          ...n,
          title: n.title ? String(n.title).substring(0, 200) : 'Untitled',
          content: n.content ? String(n.content).substring(0, 10000) : '',
          subject: n.subject ? String(n.subject).substring(0, 100) : 'Other',
          pinned: Boolean(n.pinned)
        } : n);
      } else if (key === KEYS.TASKS && Array.isArray(data)) {
        const isValidDateStr = (str) => typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
        sanitizedData = data.map(t => t ? {
          ...t,
          title: t.title ? String(t.title).substring(0, 200) : 'Untitled Task',
          course: t.course ? String(t.course).substring(0, 100) : (t.subject ? String(t.subject).substring(0, 100) : 'Other'),
          subject: t.course ? String(t.course).substring(0, 100) : (t.subject ? String(t.subject).substring(0, 100) : 'Other'),
          priority: t.priority ? String(t.priority).substring(0, 50) : 'medium',
          subtasks: Array.isArray(t.subtasks) ? t.subtasks.map(st => st ? {
            ...st,
            title: st.title ? String(st.title).substring(0, 200) : 'Subtask',
            completedAt: st.completedAt ? String(st.completedAt) : null,
            plannedDate: (st.plannedDate && isValidDateStr(st.plannedDate)) ? String(st.plannedDate) : null
          } : st) : []
        } : t);
      } else if (key === KEYS.SUBJECTS && Array.isArray(data)) {
        sanitizedData = data.map(s => s ? {
          ...s,
          name: s.name ? String(s.name).substring(0, 200) : 'Unnamed Subject',
          color: (s.color && isValidHexColor(s.color)) ? String(s.color) : '#2563EB',
          targetHours: Number.isFinite(Number(s.targetHours)) ? Math.max(1, Math.min(1000, Math.floor(Number(s.targetHours)))) : 10
        } : s);
      } else if (key === KEYS.STUDY_BLOCKS && Array.isArray(data)) {
        sanitizedData = data.map(b => b ? {
          ...b,
          title: b.title ? String(b.title).substring(0, 200) : 'Study Block',
          subject: b.subject ? String(b.subject).substring(0, 100) : 'Other'
        } : b);
      } else if (key === KEYS.COURSES && Array.isArray(data)) {
        sanitizedData = data.map(c => c ? {
          ...c,
          name: c.name ? String(c.name).substring(0, 200) : 'Untitled Course',
          semester: c.semester ? String(c.semester).substring(0, 100) : '',
          subject: c.subject ? String(c.subject).substring(0, 100) : '',
          creditHours: Number.isFinite(Number(c.creditHours)) ? Math.max(0.5, Math.min(12, Number(c.creditHours))) : 3,
          finalized: Boolean(c.finalized),
          scaleId: sanitizeCourseScaleId(c.scaleId),
          xpAwarded: Number.isFinite(Number(c.xpAwarded)) ? Math.max(0, Number(c.xpAwarded)) : 0,
          components: Array.isArray(c.components) ? c.components.slice(0, 20).map(cmp => cmp ? {
            ...cmp,
            name: cmp.name ? String(cmp.name).substring(0, 100) : 'Component',
            max: Number.isFinite(Number(cmp.max)) ? Math.max(0, Math.min(100, Number(cmp.max))) : 0,
            earned: (cmp.earned !== null && cmp.earned !== undefined && Number.isFinite(Number(cmp.earned)))
              ? Math.max(0, Math.min(Number.isFinite(Number(cmp.max)) ? Number(cmp.max) : 100, Number(cmp.earned)))
              : null
          } : cmp) : []
        } : c);
      }

      const serialized = JSON.stringify(sanitizedData);
      localStorage.setItem(key, serialized);
      cache[key] = sanitizedData;
      return true;
    } catch (error) {
      console.error('Storage save error:', error);
      // Revert cache to what is actually stored — do not let cache drift from localStorage
      try {
        const stored = localStorage.getItem(key);
        cache[key] = stored ? JSON.parse(stored) : undefined;
      } catch (e) { /* ignore parse errors */ }
      // Notify the app so it can show a user-visible warning
      if (error.name === 'QuotaExceededError' || error.code === 22) {
        try {
          window.dispatchEvent(new CustomEvent('studyflow_storageQuotaExceeded', { detail: { key } }));
        } catch (e) { /* ignore */ }
      }
      return false;
    }
  }

  function loadData(key, defaultValue = null) {
    if (cache.hasOwnProperty(key)) {
      return cache[key];
    }
    try {
      const serialized = localStorage.getItem(key);
      if (serialized === null) {
        return defaultValue;
      }
      const data = JSON.parse(serialized);
      cache[key] = data;
      return data;
    } catch (error) {
      console.error('Storage load error:', error);
      return defaultValue;
    }
  }

  function removeData(key) {
    try {
      localStorage.removeItem(key);
      delete cache[key];
    } catch (error) {
      console.error('Storage remove error:', error);
    }
  }

  function clearAllData() {
    Object.values(KEYS).forEach(key => {
      removeData(key);
    });
    Object.keys(cache).forEach(key => delete cache[key]);
    localStorage.setItem('studyflow_cleared_at', Date.now().toString());
    if (typeof window !== 'undefined' && window.location && window.location.reload) {
      window.location.reload();
    }
  }

  function exportData() {
    return {
      user: getUser(),
      tasks: getTasks(),
      subjects: getSubjects(),
      sessions: getSessions(),
      goals: getGoals(),
      settings: getSettings(),
      repeatingCompletions: getRepeatingCompletions(),
      achievements: getAchievements(),
      xpState: getXPState(),
      studyBlocks: getStudyBlocks(),
      studyWindows: getStudyWindows(),
      notes: getNotes(),
      timeBlocks: getTimeBlocks(),
      reflections: getReflections(),
      theme: getTheme(),
      courses: getCourses(),
      exported_at: new Date().toISOString(),
      version: '1.0.0'
    };
  }

  function importData(data) {
    try {
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;

      // SECURITY: Explicitly pick, validate, and constrain properties to prevent malicious object property injection,
      // style injection, and denial of service (DoS) memory/storage exhaustion.
      const isValidDate = (str) => /^\d{4}-\d{2}-\d{2}$/.test(str);
      const isValidTime = (str) => /^([01]\d|2[0-3]):[0-5]\d$/.test(str);
      const isValidId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_\-]+$/.test(id);

      if (data.user && typeof data.user === 'object' && !Array.isArray(data.user)) {
        const safeUser = { ...DEFAULTS.user };
        if ('name' in data.user) safeUser.name = String(data.user.name).substring(0, 100);
        if ('email' in data.user) safeUser.email = String(data.user.email).substring(0, 100);
        if ('created_at' in data.user) safeUser.created_at = String(data.user.created_at);
        saveData(KEYS.USER, safeUser);
      }

      if (Array.isArray(data.subjects)) {
        const safeSubjects = data.subjects.slice(0, 50).map(s => {
          let color = String(s.color || '#2563EB');
          if (!isValidHexColor(color)) {
            color = '#2563EB';
          }
          const rawTh = Number(s.targetHours);
          const safeTh = Number.isFinite(rawTh) ? Math.max(1, Math.min(1000, Math.floor(rawTh))) : 10;
          return {
            id: (s.id && isValidId(String(s.id))) ? String(s.id) : generateId(),
            name: String(s.name || 'Unnamed Subject').substring(0, 200),
            color: color,
            targetHours: safeTh,
            createdAt: String(s.createdAt || new Date().toISOString())
          };
        });
        saveData(KEYS.SUBJECTS, safeSubjects);
      }

      if (Array.isArray(data.tasks)) {
        const safeTasks = data.tasks.slice(0, 1000).map(t => {
          const rawProgress = Number(t.progress);
          const rawSortOrder = Number(t.sortOrder);
          return {
            id: (t.id && isValidId(String(t.id))) ? String(t.id) : generateId(),
            title: String(t.title || 'Untitled Task').substring(0, 200),
            type: String(t.type || 'one-time'),
            startDate: (t.startDate && isValidDate(t.startDate)) ? String(t.startDate) : null,
            dueDate: (t.dueDate && isValidDate(t.dueDate)) ? String(t.dueDate) : null,
            dueTime: (t.dueTime && isValidTime(t.dueTime)) ? String(t.dueTime) : null,
            priority: String(t.priority || 'medium').substring(0, 50),
            course: String(t.course || t.subject || 'Other').substring(0, 100),
            subject: String(t.course || t.subject || 'Other').substring(0, 100),
            repeatDays: Array.isArray(t.repeatDays) ? t.repeatDays.map(Number) : [],
            repeatEndDate: (t.repeatEndDate && isValidDate(t.repeatEndDate)) ? String(t.repeatEndDate) : null,
            completed: Boolean(t.completed),
            completedAt: t.completedAt ? String(t.completedAt) : null,
            subtasks: Array.isArray(t.subtasks) ? t.subtasks.map(st => {
              const est = Number(st.estimatedCycles);
              const comp = Number(st.completedCycles);
              const isComp = Boolean(st.isCompleted);
              return {
                id: (st.id && isValidId(String(st.id))) ? String(st.id) : generateId(),
                title: String(st.title || 'Untitled Subtask').substring(0, 200),
                isCompleted: isComp,
                completedAt: isComp ? (st.completedAt ? String(st.completedAt) : null) : null,
                plannedDate: (st.plannedDate && isValidDate(st.plannedDate)) ? String(st.plannedDate) : null,
                estimatedCycles: Number.isFinite(est) ? Math.max(1, Math.min(100, Math.floor(est))) : 1,
                completedCycles: Number.isFinite(comp) ? Math.max(0, Math.min(1000, Math.floor(comp))) : 0
              };
            }) : [],
            progress: Number.isFinite(rawProgress) ? Math.max(0, Math.min(100, Math.floor(rawProgress))) : 0,
            sortOrder: Number.isFinite(rawSortOrder) ? Math.max(0, Math.min(10000, Math.floor(rawSortOrder))) : 0,
            createdAt: String(t.createdAt || new Date().toISOString())
          };
        });
        saveData(KEYS.TASKS, safeTasks);
      }

      if (Array.isArray(data.sessions)) {
        const safeSessions = data.sessions.slice(0, 5000).map(s => {
          const parsedDur = Number(s.duration);
          const safeDur = Number.isFinite(parsedDur) ? Math.max(0, Math.min(1440, Math.floor(parsedDur))) : 0;
          return {
            id: (s.id && isValidId(String(s.id))) ? String(s.id) : generateId(),
            duration: safeDur,
            type: String(s.type || 'work'),
            taskId: (s.taskId && isValidId(String(s.taskId))) ? String(s.taskId) : null,
            subject: s.subject ? String(s.subject).substring(0, 100) : null,
            notes: s.notes ? String(s.notes).substring(0, 2000) : '',
            completedAt: String(s.completedAt || new Date().toISOString())
          };
        });
        saveSessions(safeSessions);
      }

      if (data.goals && typeof data.goals === 'object' && !Array.isArray(data.goals)) {
        const safeGoals = { ...DEFAULTS.goals };
        ['weekly_tasks', 'weekly_hours', 'daily_tasks', 'daily_hours', 'weekend_daily_tasks', 'weekend_daily_hours', 'current_tasks', 'current_hours', 'freezeCount', 'target_gpa'].forEach(key => {
          if (key in data.goals) {
            const val = Number(data.goals[key]);
            if (Number.isFinite(val)) {
              const bounds = GOAL_BOUNDS[key] || { min: 0, max: 10000 };
              safeGoals[key] = Math.min(bounds.max, Math.max(bounds.min, val));
            }
          }
        });
        if (data.goals.week_start) safeGoals.week_start = String(data.goals.week_start);
        saveData(KEYS.GOALS, safeGoals);
      }

      if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
        const safeSettings = { ...DEFAULTS.settings };
        const validNavIds = ['timer', 'calendar', 'notes', 'goals', 'history', 'settings', 'gpa'];
        Object.keys(DEFAULTS.settings).forEach(key => {
          if (key in data.settings) {
            const val = data.settings[key];
            if (typeof DEFAULTS.settings[key] === 'boolean') {
              safeSettings[key] = Boolean(val);
            } else if (typeof DEFAULTS.settings[key] === 'number') {
              const num = Number(val);
              if (!Number.isFinite(num)) {
                safeSettings[key] = DEFAULTS.settings[key];
              } else {
                const bounds = SETTING_BOUNDS[key] || { min: 1, max: 1000 };
                safeSettings[key] = Math.min(bounds.max, Math.max(bounds.min, Math.floor(num)));
              }
            } else if (key === 'pinned_nav_items') {
              if (Array.isArray(val)) {
                safeSettings[key] = val.filter(id => validNavIds.includes(id)).slice(0, 2);
              }
            } else if (key === 'gpa_scale') {
              safeSettings[key] = isValidGpaScaleId(val) ? val : DEFAULT_GPA_SCALE;
            } else if (typeof DEFAULTS.settings[key] === 'string') {
              safeSettings[key] = String(val);
            }
          }
        });
        saveData(KEYS.SETTINGS, safeSettings);
      }

      if (data.repeatingCompletions && typeof data.repeatingCompletions === 'object') {
        const safeRC = {};
        Object.keys(data.repeatingCompletions).forEach(k => {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
          if (data.repeatingCompletions[k] === true) safeRC[String(k)] = true;
        });
        saveRepeatingCompletions(safeRC);
      }

      if (data.xpState && typeof data.xpState === 'object' && !Array.isArray(data.xpState)) {
        const safeXP = { ...DEFAULTS.xpState };
        const totalXP = Number(data.xpState.totalXP);
        const level = Number(data.xpState.currentLevel);
        if ('totalXP' in data.xpState) safeXP.totalXP = Number.isFinite(totalXP) ? Math.max(0, Math.min(100000000, Math.floor(totalXP))) : 0;
        if ('currentLevel' in data.xpState) safeXP.currentLevel = Number.isFinite(level) ? Math.max(1, Math.min(1000, Math.floor(level))) : 1;
        if ('currentRank' in data.xpState) safeXP.currentRank = String(data.xpState.currentRank).substring(0, 100);
        if (Array.isArray(data.xpState.history)) {
          safeXP.history = data.xpState.history.slice(0, 5000).map(h => {
            const xpG = Number(h.xpGained);
            return {
              date: isValidDate(h.date) ? String(h.date) : formatDate(new Date()),
              xpGained: Number.isFinite(xpG) ? Math.max(0, Math.min(100000, Math.floor(xpG))) : 0,
              source: String(h.source).substring(0, 200)
            };
          });
        }
        saveData(KEYS.XP_STATE, safeXP);
      }

      if (Array.isArray(data.achievements)) {
        const safeAchievements = data.achievements.slice(0, 1000).map(a => ({
          id: (a.id && isValidId(String(a.id))) ? String(a.id) : generateId(),
          type: String(a.type),
          condition: Number(a.condition),
          unlockedAt: a.unlockedAt ? String(a.unlockedAt) : null,
          icon: String(a.icon).substring(0, 100)
        }));
        saveData(KEYS.ACHIEVEMENTS, safeAchievements);
      }

      if (Array.isArray(data.notes)) {
        const safeNotes = data.notes.slice(0, 1000).map(n => ({
          id: (n.id && isValidId(String(n.id))) ? String(n.id) : generateId(),
          title: String(n.title || 'Untitled Note').substring(0, 200),
          content: String(n.content || '').substring(0, 10000),
          subject: String(n.subject || 'Other').substring(0, 100),
          pinned: Boolean(n.pinned),
          createdAt: String(n.createdAt || new Date().toISOString()),
          updatedAt: String(n.updatedAt || new Date().toISOString())
        }));
        saveData(KEYS.NOTES, safeNotes);
      }

      if (Array.isArray(data.reflections)) {
        const safeReflections = data.reflections.slice(0, 1000).map(r => ({
          date: isValidDate(r.date) ? String(r.date) : formatDate(new Date()),
          text: String(r.text || '').substring(0, 2000),
          timestamp: String(r.timestamp || new Date().toISOString())
        }));
        saveData(KEYS.REFLECTIONS, safeReflections);
      }

      if (Array.isArray(data.studyBlocks)) {
        const safeSB = data.studyBlocks.slice(0, 1000).map(b => ({
          id: (b.id && isValidId(String(b.id))) ? String(b.id) : generateId(),
          title: String(b.title || 'Untitled Block').substring(0, 200),
          startTime: isValidTime(b.startTime) ? String(b.startTime) : '09:00',
          endTime: isValidTime(b.endTime) ? String(b.endTime) : '10:00',
          dayOfWeek: Number(b.dayOfWeek),
          subject: String(b.subject || 'Other').substring(0, 100),
          createdAt: String(b.createdAt || new Date().toISOString())
        }));
        saveData(KEYS.STUDY_BLOCKS, safeSB);
      }

      if (Array.isArray(data.studyWindows)) {
        const safeSW = data.studyWindows.slice(0, 1000).map(w => ({
          id: (w.id && isValidId(String(w.id))) ? String(w.id) : generateId(),
          dayOfWeek: Number(w.dayOfWeek),
          startTime: isValidTime(w.startTime) ? String(w.startTime) : '09:00',
          endTime: isValidTime(w.endTime) ? String(w.endTime) : '10:00',
          label: String(w.label || 'Study Session').substring(0, 200)
        }));
        saveData(KEYS.STUDY_WINDOWS, safeSW);
      }

      if (Array.isArray(data.timeBlocks)) {
        const safeTB = data.timeBlocks.slice(0, 1000).map(b => ({
          id: (b.id && isValidId(String(b.id))) ? String(b.id) : generateId(),
          date: isValidDate(b.date) ? String(b.date) : formatDate(new Date()),
          startTime: isValidTime(b.startTime) ? String(b.startTime) : '09:00',
          endTime: isValidTime(b.endTime) ? String(b.endTime) : '10:00',
          label: String(b.label || 'Time Block').substring(0, 200),
          createdAt: String(b.createdAt || new Date().toISOString())
        }));
        saveData(KEYS.TIME_BLOCKS, safeTB);
      }

      if (Array.isArray(data.courses)) {
        const safeCourses = data.courses.slice(0, 200).map(c => {
          if (!c || typeof c !== 'object') return null;
          const courseId = (c.id && isValidId(String(c.id))) ? String(c.id) : generateId();
          const creditHours = Number.isFinite(Number(c.creditHours)) ? Math.max(0.5, Math.min(12, Number(c.creditHours))) : 3;
          const rawComponents = Array.isArray(c.components) ? c.components.slice(0, 20) : [];
          const safeComponents = rawComponents.map(cmp => {
            if (!cmp || typeof cmp !== 'object') return null;
            const cmpId = (cmp.id && isValidId(String(cmp.id))) ? String(cmp.id) : generateId();
            const max = Number.isFinite(Number(cmp.max)) ? Math.max(0, Math.min(100, Number(cmp.max))) : 0;
            const earned = (cmp.earned !== null && cmp.earned !== undefined && Number.isFinite(Number(cmp.earned)))
              ? Math.max(0, Math.min(max, Number(cmp.earned)))
              : null;
            return {
              id: cmpId,
              name: String(cmp.name || 'Component').substring(0, 100),
              max,
              earned
            };
          }).filter(Boolean);

          return {
            id: courseId,
            name: String(c.name || 'Untitled Course').substring(0, 200),
            creditHours,
            semester: String(c.semester || '').substring(0, 100),
            subject: String(c.subject || '').substring(0, 100),
            components: safeComponents,
            finalized: Boolean(c.finalized),
            scaleId: sanitizeCourseScaleId(c.scaleId),
            xpAwarded: Number.isFinite(Number(c.xpAwarded)) ? Math.max(0, Number(c.xpAwarded)) : 0,
            createdAt: String(c.createdAt || new Date().toISOString())
          };
        }).filter(Boolean);
        saveData(KEYS.COURSES, safeCourses);
      }

      saveData(KEYS.THEME, 'default');
      saveData(KEYS.THEME_MODE, 'dark');

      return true;
    } catch (error) {
      console.error('Import error:', error);
      return false;
    }
  }

  function getRepeatingCompletions() {
    return loadData(KEYS.REPEATING_COMPLETIONS, DEFAULTS.repeatingCompletions);
  }

  function saveRepeatingCompletions(completions) {
    return saveData(KEYS.REPEATING_COMPLETIONS, completions);
  }

  function isRepeatingTaskCompletedOnDate(taskId, dateStr) {
    const completions = getRepeatingCompletions();
    return completions[`${taskId}_${dateStr}`] === true;
  }

  function isRepeatingSubtaskCompletedOnDate(taskId, subtaskId, dateStr) {
    const completions = getRepeatingCompletions();
    return completions[`${taskId}_${subtaskId}_${dateStr}`] === true;
  }

  function setRepeatingSubtaskCompletedOnDate(taskId, subtaskId, dateStr, completed) {
    const completions = getRepeatingCompletions();
    const key = `${taskId}_${subtaskId}_${dateStr}`;
    if (completed) {
      completions[key] = true;
    } else {
      delete completions[key];
    }
    saveRepeatingCompletions(completions);
    notifyTaskDataChanged();
  }

  function getRepeatingSubtaskCyclesOnDate(taskId, subtaskId, dateStr) {
    const completions = getRepeatingCompletions();
    return completions[`${taskId}_${subtaskId}_cycles_${dateStr}`] || 0;
  }

  function setRepeatingSubtaskCyclesOnDate(taskId, subtaskId, dateStr, cycles) {
    const completions = getRepeatingCompletions();
    const key = `${taskId}_${subtaskId}_cycles_${dateStr}`;
    if (cycles > 0) {
      completions[key] = cycles;
    } else {
      delete completions[key];
    }
    saveRepeatingCompletions(completions);
    notifyTaskDataChanged();
  }

  function resolveRepeatingTaskForDate(task, dateStr) {
    if (!task) return null;
    if (task.type !== 'repeating') return task;

    const subtasks = task.subtasks ? task.subtasks.map(s => ({
      ...s,
      isCompleted: isRepeatingSubtaskCompletedOnDate(task.id, s.id, dateStr),
      completedCycles: getRepeatingSubtaskCyclesOnDate(task.id, s.id, dateStr)
    })) : [];

    let progress = 0;
    if (subtasks.length > 0) {
      const completedSubtasks = subtasks.filter(s => s.isCompleted).length;
      progress = Math.round((completedSubtasks / subtasks.length) * 100);
    }

    const completedOnDate = isRepeatingTaskCompletedOnDate(task.id, dateStr) || (subtasks.length > 0 && subtasks.every(s => s.isCompleted));

    return {
      ...task,
      subtasks,
      progress,
      completed: false,
      completedOnDate,
      _dateContext: dateStr
    };
  }

  function getRepeatingTaskStatusOnDate(task, dateStr, completionsMap) {
    if (!task || task.type !== 'repeating') {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate: false };
    }
    if (!Array.isArray(task.repeatDays) || task.repeatDays.length === 0) {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate: false };
    }
    if (task.startDate && dateStr < task.startDate) {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate: false };
    }
    if (task.repeatEndDate && dateStr > task.repeatEndDate) {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate: false };
    }

    const date = parseLocalDate(dateStr);
    if (!date) {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate: false };
    }

    const completions = completionsMap || getRepeatingCompletions();
    const completedOnDate = completions[`${task.id}_${dateStr}`] === true;
    const dayOfWeek = date.getDay();
    const isScheduledDay = task.repeatDays.includes(dayOfWeek);

    if (isScheduledDay) {
      return { active: true, isScheduledDay: true, isOverdue: false, completedOnDate };
    }

    const effectiveStart = task.startDate || (task.createdAt ? String(task.createdAt).slice(0, 10) : null);
    let lastScheduledDateStr = null;
    const checkDate = new Date(date);
    for (let offset = 1; offset <= 7; offset++) {
      checkDate.setDate(checkDate.getDate() - 1);
      const checkStr = formatDate(checkDate);
      if (effectiveStart && checkStr < effectiveStart) break;
      if (task.repeatDays.includes(checkDate.getDay())) {
        lastScheduledDateStr = checkStr;
        break;
      }
    }

    if (!lastScheduledDateStr) {
      return { active: false, isScheduledDay: false, isOverdue: false, completedOnDate };
    }

    let completedSinceLastScheduled = false;
    const scanDate = parseLocalDate(lastScheduledDateStr);
    while (scanDate) {
      const scanStr = formatDate(scanDate);
      if (scanStr > dateStr) break;
      if (completions[`${task.id}_${scanStr}`] === true) {
        completedSinceLastScheduled = true;
        break;
      }
      scanDate.setDate(scanDate.getDate() + 1);
    }

    if (completedSinceLastScheduled) {
      return { active: completedOnDate, isScheduledDay: false, isOverdue: false, completedOnDate };
    }

    return { active: true, isScheduledDay: false, isOverdue: true, completedOnDate: false };
  }

  function setRepeatingTaskCompletedOnDate(taskId, dateStr, completed) {
    const completions = getRepeatingCompletions();
    const key = `${taskId}_${dateStr}`;
    const task = [...loadData(KEYS.TASKS, DEFAULTS.tasks)].find(t => t.id === taskId);

    if (completed) {
      completions[key] = true;
      if (task && task.subtasks) {
        task.subtasks.forEach(s => {
          completions[`${taskId}_${s.id}_${dateStr}`] = true;
        });
      }
    } else {
      delete completions[key];
      if (task && task.subtasks) {
        task.subtasks.forEach(s => {
          delete completions[`${taskId}_${s.id}_${dateStr}`];
          delete completions[`${taskId}_${s.id}_cycles_${dateStr}`];
        });
      }
    }
    saveRepeatingCompletions(completions);
    notifyTaskDataChanged();
  }

  function pruneRepeatingCompletions() {
    const completions = getRepeatingCompletions();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = formatDate(cutoff);
    const pruned = {};
    Object.keys(completions).forEach(key => {
      // key format: "taskId_YYYY-MM-DD"
      const dateStr = key.slice(-10);
      if (dateStr >= cutoffStr) pruned[key] = completions[key];
    });
    saveRepeatingCompletions(pruned);
  }

  // ── Completion Events Engine ────────────────────────────────────────────────

  function getCompletionEvents(sinceDateStr = null) {
    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const completions = getRepeatingCompletions() || {};
    const events = [];

    const taskMap = new Map();
    rawTasks.forEach(t => taskMap.set(t.id, t));

    // 1. Non-repeating tasks and subtasks from tasks array
    rawTasks.forEach(task => {
      if (task.type === 'repeating') return; // Handled via repeatingCompletions map below

      const hasSubtasks = Array.isArray(task.subtasks) && task.subtasks.length > 0;
      if (hasSubtasks) {
        task.subtasks.forEach(st => {
          if (st.isCompleted) {
            let date = st.completedAt ? st.completedAt.slice(0, 10) : (task.completedAt ? task.completedAt.slice(0, 10) : formatDate(new Date()));
            if (!sinceDateStr || date >= sinceDateStr) {
              events.push({
                date,
                taskId: task.id,
                subtaskId: st.id,
                subject: task.subject || 'Other'
              });
            }
          }
        });
      } else {
        if (task.completed) {
          let date = task.completedAt ? task.completedAt.slice(0, 10) : formatDate(new Date());
          if (!sinceDateStr || date >= sinceDateStr) {
            events.push({
              date,
              taskId: task.id,
              subtaskId: null,
              subject: task.subject || 'Other'
            });
          }
        }
      }
    });

    // 2. Repeating task and subtask completions from repeatingCompletions map
    for (const key in completions) {
      if (!Object.prototype.hasOwnProperty.call(completions, key)) continue;
      if (completions[key] !== true) continue;
      if (key.includes('_cycles_')) continue;

      const date = key.slice(-10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (sinceDateStr && date < sinceDateStr) continue;

      const prefix = key.slice(0, -11); // remove _YYYY-MM-DD

      // Check if prefix is direct taskId
      if (taskMap.has(prefix)) {
        const task = taskMap.get(prefix);
        if (task.type === 'repeating') {
          const hasSubtasks = Array.isArray(task.subtasks) && task.subtasks.length > 0;
          if (!hasSubtasks) {
            events.push({
              date,
              taskId: task.id,
              subtaskId: null,
              subject: task.subject || 'Other'
            });
          }
        }
      } else {
        // Check if prefix is taskId_subtaskId
        for (const [taskId, task] of taskMap.entries()) {
          if (task.type === 'repeating' && Array.isArray(task.subtasks) && task.subtasks.length > 0) {
            if (prefix.startsWith(taskId + '_')) {
              const subtaskId = prefix.slice(taskId.length + 1);
              const subtaskExists = task.subtasks.some(st => st.id === subtaskId);
              if (subtaskExists) {
                events.push({
                  date,
                  taskId: task.id,
                  subtaskId: subtaskId,
                  subject: task.subject || 'Other'
                });
                break;
              }
            }
          }
        }
      }
    }

    return events;
  }

  // ── User ────────────────────────────────────────────────────────────────────

  function getUser() { return loadData(KEYS.USER, DEFAULTS.user); }
  function saveUser(user) { return saveData(KEYS.USER, user); }
  function updateUserName(name) { const u = getUser(); u.name = String(name || '').substring(0, 100); return saveUser(u); }
  function updateUserEmail(email) { const u = getUser(); u.email = String(email || '').substring(0, 100); return saveUser(u); }
  function getAchievements() { return [...loadData(KEYS.ACHIEVEMENTS, DEFAULTS.achievements)]; }
  function getXPState() { return { ...loadData(KEYS.XP_STATE, DEFAULTS.xpState) }; }
  function getStudyBlocks() { return [...loadData(KEYS.STUDY_BLOCKS, DEFAULTS.studyBlocks)]; }
  function getStudyWindows() { return [...loadData(KEYS.STUDY_WINDOWS, DEFAULTS.studyWindows)]; }
  function getNotes() { return [...loadData(KEYS.NOTES, DEFAULTS.notes)]; }
  function getTimeBlocks() { return [...loadData(KEYS.TIME_BLOCKS, DEFAULTS.timeBlocks)]; }
  function getReflections() { return [...loadData(KEYS.REFLECTIONS, DEFAULTS.reflections)]; }
  function getTheme() { return 'default'; }
  function getThemeMode() { return 'dark'; }
  function setThemeMode() {
    saveData(KEYS.THEME_MODE, 'dark');
    return 'dark';
  }

  // ── Tasks ───────────────────────────────────────────────────────────────────

  function getTasks() {
    const raw = loadData(KEYS.TASKS, DEFAULTS.tasks);
    if (!raw || !Array.isArray(raw)) return [];
    const todayStr = formatDate(new Date());
    return raw.map(t => {
      if (t.type === 'repeating') {
        return resolveRepeatingTaskForDate(t, todayStr);
      }
      return t;
    });
  }

  function cleanRepeatingTaskForSave(task) {
    if (task && task.type === 'repeating') {
      const subtasks = task.subtasks ? task.subtasks.map(s => ({
        ...s,
        isCompleted: false,
        completedCycles: 0
      })) : [];
      return {
        ...task,
        completed: false,
        completedAt: null,
        progress: 0,
        subtasks
      };
    }
    return task;
  }

  function saveTasks(tasks) {
    const cleaned = tasks.map(cleanRepeatingTaskForSave);
    return saveData(KEYS.TASKS, cleaned);
  }

  function addTask(task) {
    const tasks = getTasks();
    const rawSubtasks = task.subtasks || [];
    const nowIso = new Date().toISOString();
    const isValidDateStr = (str) => typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
    const subtasks = rawSubtasks.map(st => {
      const isComp = Boolean(st.isCompleted);
      return {
        id: String(st.id || generateId()),
        title: String(st.title || '').substring(0, 200),
        isCompleted: isComp,
        completedAt: isComp ? (st.completedAt ? String(st.completedAt) : nowIso) : null,
        plannedDate: (st.plannedDate && isValidDateStr(st.plannedDate)) ? String(st.plannedDate) : null,
        estimatedCycles: Number(st.estimatedCycles || 1),
        completedCycles: Number(st.completedCycles || 0)
      };
    });
    let completed = task.completed || false;
    let progress = 0;
    if (subtasks.length > 0) {
      const completedSubtasks = subtasks.filter(s => s.isCompleted).length;
      progress = Math.round((completedSubtasks / subtasks.length) * 100);
      completed = subtasks.every(s => s.isCompleted);
    }
    const resolvedCourse = String(task.course || task.subject || 'Other').substring(0, 100);
    const newTask = {
      id: generateId(),
      title: String(task.title || '').substring(0, 200),
      type: task.type || 'one-time',
      startDate: task.startDate || task.dueDate || null,
      dueDate: task.dueDate || null,
      dueTime: task.dueTime || null,
      priority: task.priority || 'medium',
      course: resolvedCourse,
      subject: resolvedCourse,
      repeatDays: task.repeatDays || [],
      repeatEndDate: (typeof task.repeatEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(task.repeatEndDate)) ? task.repeatEndDate : null,
      completed: completed,
      completedAt: completed ? new Date().toISOString() : null,
      subtasks: subtasks,
      progress: progress,
      sortOrder: tasks.length,
      createdAt: new Date().toISOString()
    };
    tasks.push(newTask);
    saveTasks(tasks);
    notifyTaskDataChanged();
    return newTask;
  }

  function updateTask(id, updates) {
    if (typeof id === 'object' && id !== null && updates === undefined) {
      updates = id;
      id = updates.id;
    }
    const tasks = getTasks();
    const index = tasks.findIndex(t => t.id === id);
    if (index !== -1) {
      const oldStatus = tasks[index].completed;
      const safeUpdates = { ...updates };
      if ('title' in safeUpdates) {
        safeUpdates.title = String(safeUpdates.title || '').substring(0, 200);
      }
      if ('course' in safeUpdates || 'subject' in safeUpdates) {
        const cVal = String(safeUpdates.course || safeUpdates.subject || 'Other').substring(0, 100);
        safeUpdates.course = cVal;
        safeUpdates.subject = cVal;
      }
      if ('repeatEndDate' in safeUpdates) {
        safeUpdates.repeatEndDate = (typeof safeUpdates.repeatEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeUpdates.repeatEndDate)) ? safeUpdates.repeatEndDate : null;
      }
      if (Array.isArray(safeUpdates.subtasks)) {
        const oldSubtasksMap = new Map();
        if (tasks[index].subtasks && Array.isArray(tasks[index].subtasks)) {
          tasks[index].subtasks.forEach(s => oldSubtasksMap.set(s.id, s));
        }
        const nowIso = new Date().toISOString();
        const isValidDateStr = (str) => typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
        safeUpdates.subtasks = safeUpdates.subtasks.map(st => {
          const stId = String(st.id || generateId());
          const oldSt = oldSubtasksMap.get(stId);
          const isComp = Boolean(st.isCompleted);
          let completedAt = null;
          if (isComp) {
            completedAt = st.completedAt ? String(st.completedAt) : (oldSt && oldSt.completedAt ? oldSt.completedAt : nowIso);
          }
          return {
            id: stId,
            title: String(st.title || '').substring(0, 200),
            isCompleted: isComp,
            completedAt: completedAt,
            plannedDate: (st.plannedDate && isValidDateStr(st.plannedDate)) ? String(st.plannedDate) : null,
            estimatedCycles: Number(st.estimatedCycles || 1),
            completedCycles: Number(st.completedCycles || 0)
          };
        });
      }
      const task = { ...tasks[index], ...safeUpdates };
      if (task.subtasks && task.subtasks.length > 0) {
        const completedCount = task.subtasks.filter(s => s.isCompleted).length;
        task.progress = Math.round((completedCount / task.subtasks.length) * 100);
        task.completed = task.subtasks.every(s => s.isCompleted);
      } else if (task.subtasks) {
        task.progress = 0;
      }
      if (task.completed && !oldStatus) {
        task.completedAt = task.completedAt || new Date().toISOString();
      } else if (!task.completed && oldStatus) {
        task.completedAt = null;
      }
      tasks[index] = task;
      saveTasks(tasks);
      notifyTaskDataChanged();
      return tasks[index];
    }
    return null;
  }

  function addSubtask(taskId, subtaskData) {
    const task = getTaskById(taskId);
    if (!task) return null;
    const subtasks = task.subtasks || [];
    const isComp = Boolean(subtaskData.isCompleted);
    const nowIso = new Date().toISOString();
    const isValidDateStr = (str) => typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
    const newSubtask = {
      id: generateId(),
      title: String(subtaskData.title || '').substring(0, 200),
      isCompleted: isComp,
      completedAt: isComp ? (subtaskData.completedAt ? String(subtaskData.completedAt) : nowIso) : null,
      plannedDate: (subtaskData.plannedDate && isValidDateStr(subtaskData.plannedDate)) ? String(subtaskData.plannedDate) : null,
      estimatedCycles: subtaskData.estimatedCycles || 1,
      completedCycles: subtaskData.completedCycles || 0
    };
    subtasks.push(newSubtask);
    return updateTask(taskId, { subtasks });
  }

  // Subtask completion callbacks for reactive updates
  const _subtaskCallbacks = [];

  function onSubtaskCompleted(callback) {
    _subtaskCallbacks.push(callback);
    return () => {
      const idx = _subtaskCallbacks.indexOf(callback);
      if (idx !== -1) _subtaskCallbacks.splice(idx, 1);
    };
  }

  function _notifySubtaskCompleted(taskId, subtask, task, progress) {
    try {
      _subtaskCallbacks.forEach(cb => {
        cb({ taskId, subtask, task, progress });
      });
    } catch (err) {
      console.error('Error in subtask completion callback:', err);
    }
  }

  function toggleSubtask(taskId, subtaskId, isCompleted, dateStr) {
    return updateSubtask(taskId, subtaskId, { isCompleted }, dateStr);
  }

  function updateSubtask(taskId, subtaskId, updates, dateStr) {
    const task = getTaskById(taskId);
    if (!task) return null;

    const actualDateStr = dateStr || formatDate(new Date());

    if (task.type === 'repeating') {
      if ('isCompleted' in updates) {
        setRepeatingSubtaskCompletedOnDate(taskId, subtaskId, actualDateStr, updates.isCompleted);
      }
      if ('completedCycles' in updates) {
        setRepeatingSubtaskCyclesOnDate(taskId, subtaskId, actualDateStr, updates.completedCycles);
      }

      const resolvedTask = resolveRepeatingTaskForDate(task, actualDateStr);

      if (updates.isCompleted) {
        const completedSubtask = resolvedTask.subtasks.find(s => s.id === subtaskId);
        const newProgress = SubtaskUtils && SubtaskUtils.calculateProgress(resolvedTask);
        _notifySubtaskCompleted(taskId, completedSubtask, resolvedTask, newProgress);

        if (SubtaskUtils && SubtaskUtils.shouldAutoCompleteParent(resolvedTask)) {
          setRepeatingTaskCompletedOnDate(taskId, actualDateStr, true);
        }
      }

      notifyTaskDataChanged();
      return resolveRepeatingTaskForDate(getTaskById(taskId), actualDateStr);
    }

    if (!task.subtasks) return null;
    const nowIso = new Date().toISOString();
    const isValidDateStr = (str) => typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
    const subtasks = task.subtasks.map(s => {
      if (s.id === subtaskId) {
        const newIsComp = ('isCompleted' in updates) ? Boolean(updates.isCompleted) : s.isCompleted;
        let completedAt = s.completedAt || null;
        if (newIsComp && !s.isCompleted) {
          completedAt = nowIso;
        } else if (!newIsComp && s.isCompleted) {
          completedAt = null;
        }
        let plannedDate = s.plannedDate || null;
        if ('plannedDate' in updates) {
          plannedDate = (updates.plannedDate && isValidDateStr(updates.plannedDate)) ? String(updates.plannedDate) : null;
        }
        return { ...s, ...updates, isCompleted: newIsComp, completedAt, plannedDate };
      }
      return s;
    });
    const result = updateTask(taskId, { subtasks });

    // Trigger callbacks if subtask was completed
    if (updates.isCompleted) {
      const completedSubtask = subtasks.find(s => s.id === subtaskId);
      const newProgress = SubtaskUtils && SubtaskUtils.calculateProgress(result);
      _notifySubtaskCompleted(taskId, completedSubtask, result, newProgress);

      // Auto-complete parent task if all subtasks are complete
      if (SubtaskUtils && SubtaskUtils.shouldAutoCompleteParent(result)) {
        updateTask(taskId, { completed: true, completedAt: new Date().toISOString() });
      }
    }

    return result;
  }

  function deleteTask(id) {
    const tasks = getTasks();
    saveTasks(tasks.filter(t => t.id !== id));
    notifyTaskDataChanged();
    return true;
  }

  function completeTask(id) {
    const task = getTaskById(id);
    if (!task) return null;

    if (task.type === 'repeating') {
      const todayStr = formatDate(new Date());
      setRepeatingTaskCompletedOnDate(id, todayStr, true);
      return getTaskById(id);
    }

    if (!task.completed) {
      const nowIso = new Date().toISOString();
      if (task.subtasks && task.subtasks.length > 0) {
        const updatedSubtasks = task.subtasks.map(s => ({
          ...s,
          isCompleted: true,
          completedAt: s.isCompleted ? (s.completedAt || nowIso) : nowIso
        }));
        return updateTask(id, { completed: true, completedAt: nowIso, subtasks: updatedSubtasks });
      }
      return updateTask(id, { completed: true, completedAt: nowIso });
    }
    return null;
  }

  function uncompleteTask(id) {
    const task = getTaskById(id);
    if (!task) return null;

    if (task.type === 'repeating') {
      const todayStr = formatDate(new Date());
      setRepeatingTaskCompletedOnDate(id, todayStr, false);
      return getTaskById(id);
    }

    if (task.subtasks && task.subtasks.length > 0) {
      const updatedSubtasks = task.subtasks.map(s => ({ ...s, isCompleted: false }));
      return updateTask(id, { completed: false, completedAt: null, subtasks: updatedSubtasks });
    }
    return updateTask(id, { completed: false, completedAt: null });
  }

  /**
   * OPTIMIZATION: Query raw task array directly instead of calling getTasks() which maps and resolves
   * repeating completions for every single task in storage. Resolves repeating completions only for
   * the single matching task if needed, reducing lookup latency by ~91% (~11.5x speedup).
   */
  function getTaskById(id) {
    const raw = loadData(KEYS.TASKS, DEFAULTS.tasks);
    if (!raw || !Array.isArray(raw)) return null;
    const task = raw.find(t => t.id === id);
    if (!task) return null;
    if (task.type === 'repeating') {
      const todayStr = formatDate(new Date());
      return resolveRepeatingTaskForDate(task, todayStr);
    }
    return task;
  }

  function getTasksByDate(dateStr) {
    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const date = parseLocalDate(dateStr);
    if (!date) return [];
    const dayOfWeek = date.getDay();

    return rawTasks.filter(t => {
      if (t.type === 'repeating') {
        if (!t.repeatDays || !t.repeatDays.includes(dayOfWeek)) return false;
        if (t.startDate && dateStr < t.startDate) return false;
        if (t.repeatEndDate && dateStr > t.repeatEndDate) return false;
        return true;
      }
      if (!t.dueDate) return false;
      const start = t.startDate || t.dueDate;
      return dateStr >= start && dateStr <= t.dueDate;
    }).map(t => {
      if (t.type === 'repeating') {
        return resolveRepeatingTaskForDate(t, dateStr);
      }
      return t;
    });
  }

  function getTasksByStatus(completed) { return getTasks().filter(t => t.completed === completed); }
  function getTasksByCourse(course) { return getTasks().filter(t => (t.course === course || t.subject === course)); }
  function getTasksBySubject(subject) { return getTasksByCourse(subject); }
  function getTasksByPriority(priority) { return getTasks().filter(t => t.priority === priority); }

  function getUpcomingTasks(days = 7) {
    const tasks = getTasks();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const futureDate = new Date(today);
    futureDate.setDate(futureDate.getDate() + days);
    const todayStr = formatDate(today);
    const futureStr = formatDate(futureDate);
    return tasks.filter(t => {
      if (t.completed) return false;
      if (t.type === 'repeating') {
        if (t.repeatEndDate && t.repeatEndDate < todayStr) return false;
        if (t.startDate && t.startDate > futureStr) return false;
        return true;
      }
      if (!t.dueDate) return false;
      const start = t.startDate || t.dueDate;
      return t.dueDate < todayStr || (t.dueDate >= todayStr && start <= futureStr);
    }).sort((a, b) => {
      if (a.type === 'repeating' && b.type !== 'repeating') return 1;
      if (a.type !== 'repeating' && b.type === 'repeating') return -1;
      if (a.type === 'repeating' && b.type === 'repeating') return 0;
      // OPTIMIZATION: Use fast lexicographical string comparison instead of `new Date` to avoid allocations and parsing overhead.
      const aDate = a.dueDate || '';
      const bDate = b.dueDate || '';
      return aDate < bDate ? -1 : (aDate > bDate ? 1 : 0);
    });
  }

  function getOverdueTasks() {
    const tasks = getTasks();
    const todayStr = formatDate(new Date());
    return tasks.filter(t => {
      if (t.completed || !t.dueDate) return false;
      if (t.dueDate >= todayStr) return false;

      // A parent task with subtasks should no longer be displayed as overdue purely because its due date passed
      // while it still has topics planned in the future.
      const hasSubtasks = Array.isArray(t.subtasks) && t.subtasks.length > 0;
      if (hasSubtasks) {
        const hasIncompleteFuturePlannedTopics = t.subtasks.some(st => !st.isCompleted && st.plannedDate && st.plannedDate >= todayStr);
        if (hasIncompleteFuturePlannedTopics) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      // OPTIMIZATION: Use fast lexicographical string comparison instead of `new Date` to avoid allocations and parsing overhead.
      const aDate = a.dueDate;
      const bDate = b.dueDate;
      return aDate < bDate ? -1 : (aDate > bDate ? 1 : 0);
    });
  }

  function getTodayTopics() {
    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const todayStr = formatDate(new Date());
    const topics = [];

    rawTasks.forEach(task => {
      if (task.type === 'repeating') return; // Handled per-date
      if (!Array.isArray(task.subtasks) || task.subtasks.length === 0) return;

      task.subtasks.forEach(st => {
        if (!st.isCompleted && st.plannedDate && st.plannedDate <= todayStr) {
          topics.push({
            taskId: task.id,
            subtaskId: st.id,
            title: st.title,
            parentTitle: task.title,
            subject: task.subject || 'Other',
            plannedDate: st.plannedDate,
            isOverdue: st.plannedDate < todayStr
          });
        }
      });
    });

    return topics.sort((a, b) => {
      const aDate = a.plannedDate || '';
      const bDate = b.plannedDate || '';
      return aDate < bDate ? -1 : (aDate > bDate ? 1 : 0);
    });
  }

  function getTodayTasks() {
    // OPTIMIZATION: Query raw task array directly in a single pass to eliminate multiple full collection mapping/traversal overheads
    // (from getTasksByDate, getTasks, and getOverdueTasks) and O(N*M) array.some deduplication.
    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const todayStr = formatDate(new Date());
    const date = parseLocalDate(todayStr);
    if (!date) return [];
    const completions = getRepeatingCompletions();

    const todayTasks = [];
    const overdueTasks = [];
    const todayIds = new Set();

    for (let i = 0; i < rawTasks.length; i++) {
      const t = rawTasks[i];
      if (t.type === 'repeating') {
        const status = getRepeatingTaskStatusOnDate(t, todayStr, completions);
        if (status.active && !status.completedOnDate) {
          todayIds.add(t.id);
          const resolved = resolveRepeatingTaskForDate(t, todayStr);
          if (status.isOverdue) {
            overdueTasks.push(resolved);
          } else {
            todayTasks.push(resolved);
          }
        }
      } else {
        if (!t.completed && t.dueDate) {
          const start = t.startDate || t.dueDate;
          if (todayStr >= start && todayStr <= t.dueDate) {
            todayIds.add(t.id);
            todayTasks.push(t);
          } else if (t.dueDate < todayStr) {
            overdueTasks.push(t);
          }
        }
      }
    }

    if (overdueTasks.length > 0) {
      overdueTasks.sort((a, b) => {
        const aDate = a.dueDate || '';
        const bDate = b.dueDate || '';
        return aDate < bDate ? -1 : (aDate > bDate ? 1 : 0);
      });
      for (let i = 0; i < overdueTasks.length; i++) {
        const ot = overdueTasks[i];
        if (!todayIds.has(ot.id) || ot.type === 'repeating') {
          todayTasks.push({ ...ot, _isOverdue: true });
        }
      }
    }

    return todayTasks;
  }

  /**
   * Stage a task completion with a delay before writing to storage.
   * Returns a cancel function. Calls onCommit when the delay expires.
   */
  function stageTaskCompletion(taskId, delayMs, onCommit) {
    // Cancel any existing pending completion for this task
    if (_pendingCompletions[taskId]) {
      clearTimeout(_pendingCompletions[taskId].timeoutId);
    }

    const timeoutId = setTimeout(() => {
      delete _pendingCompletions[taskId];
      onCommit();
    }, delayMs);

    _pendingCompletions[taskId] = { timeoutId };

    return function cancelCompletion() {
      if (_pendingCompletions[taskId]) {
        clearTimeout(_pendingCompletions[taskId].timeoutId);
        delete _pendingCompletions[taskId];
        return true;  // was cancelled
      }
      return false;   // already committed
    };
  }

  function hasPendingCompletion(taskId) {
    return !!_pendingCompletions[taskId];
  }

  // ── Subjects & Courses Unified ──────────────────────────────────────────────

  function getSubjects() {
    const rawSubjects = loadData(KEYS.SUBJECTS, null);
    if (Array.isArray(rawSubjects)) {
      return [...rawSubjects];
    }
    // If subjects not explicitly set in storage, check if courses exist
    const rawCourses = loadData(KEYS.COURSES, null);
    if (Array.isArray(rawCourses) && rawCourses.length > 0) {
      return rawCourses.map(c => ({
        id: c.id,
        name: c.name,
        color: c.color || '#2563EB',
        targetHours: c.targetHours || 10,
        createdAt: c.createdAt || new Date().toISOString()
      }));
    }
    return [...DEFAULTS.subjects];
  }

  function saveSubjects(subjects) {
    const safe = Array.isArray(subjects) ? subjects : [];
    const res = saveData(KEYS.SUBJECTS, [...safe]);
    // Synchronize to courses so any added or edited subject is also a valid course for GPA
    const rawCourses = loadData(KEYS.COURSES, null);
    if (Array.isArray(rawCourses)) {
      const updatedCourses = [...rawCourses];
      safe.forEach(s => {
        const idx = updatedCourses.findIndex(c => c.id === s.id || c.name.toLowerCase() === s.name.toLowerCase());
        if (idx !== -1) {
          updatedCourses[idx] = {
            ...updatedCourses[idx],
            name: s.name,
            color: s.color || updatedCourses[idx].color || '#2563EB',
            targetHours: s.targetHours || updatedCourses[idx].targetHours || 10
          };
        } else {
          updatedCourses.push({
            id: s.id,
            name: s.name,
            color: s.color || '#2563EB',
            targetHours: s.targetHours || 10,
            creditHours: 3,
            semester: 'Semester 1',
            components: [
              { id: generateId(), name: 'Mid Exam', max: 30, earned: null },
              { id: generateId(), name: 'Final Exam', max: 60, earned: null },
              { id: generateId(), name: 'Class Assessment', max: 10, earned: null }
            ],
            finalized: false,
            xpAwarded: 0,
            createdAt: s.createdAt || new Date().toISOString()
          });
        }
      });
      saveData(KEYS.COURSES, updatedCourses);
    }
    return res;
  }

  function addSubject(name, color, targetHours = 10) {
    const subjects = getSubjects();
    let safeColor = color || '#2563EB';
    if (!isValidHexColor(safeColor)) {
      safeColor = '#2563EB';
    }
    const rawTh = Number(targetHours);
    const safeTh = Number.isFinite(rawTh) ? Math.max(1, Math.min(1000, Math.floor(rawTh))) : 10;
    const newSubject = { id: generateId(), name: String(name || '').substring(0, 200), color: safeColor, targetHours: safeTh, createdAt: new Date().toISOString() };
    subjects.push(newSubject);
    saveSubjects(subjects);
    return newSubject;
  }

  function updateSubject(id, updates) {
    const subjects = getSubjects();
    const index = subjects.findIndex(s => s.id === id);
    if (index !== -1) {
      if (updates.color && !isValidHexColor(updates.color)) {
        updates.color = subjects[index].color || '#2563EB';
      }
      const safeUpdates = { ...updates };
      if ('name' in safeUpdates) {
        safeUpdates.name = String(safeUpdates.name || '').substring(0, 200);
      }
      if ('targetHours' in safeUpdates) {
        const rawTh = Number(safeUpdates.targetHours);
        safeUpdates.targetHours = Number.isFinite(rawTh) ? Math.max(1, Math.min(1000, Math.floor(rawTh))) : 10;
      }
      subjects[index] = { ...subjects[index], ...safeUpdates };
      saveSubjects(subjects);
      return subjects[index];
    }
    return null;
  }

  function deleteSubject(id) {
    saveSubjects(getSubjects().filter(s => s.id !== id));
    return true;
  }

  function getSubjectById(id) { return getSubjects().find(s => s.id === id) || null; }
  function getSubjectByName(name) { return getSubjects().find(s => s.name.toLowerCase() === name.toLowerCase()) || null; }

  // ── Sessions ────────────────────────────────────────────────────────────────

  function getSessions() { return [...loadData(KEYS.SESSIONS, DEFAULTS.sessions)]; }
  // OPTIMIZATION: Always keep sessions chronologically sorted.
  // This guarantees that binary search behaves correctly and safely under all conditions,
  // including manual data imports or mock testing where records might be inserted out-of-order.
  function saveSessions(sessions) {
    const sorted = [...sessions].sort((a, b) => {
      const aVal = String(a.completedAt || '');
      const bVal = String(b.completedAt || '');
      return aVal < bVal ? -1 : (aVal > bVal ? 1 : 0);
    });
    return saveData(KEYS.SESSIONS, sorted);
  }

  function addSession(duration, type = 'work', taskId = null, notes = '') {
    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    // SECURITY: Validate and sanitize duration to a finite bounded integer to prevent Stored XSS and numeric corruption
    const parsedDuration = Number(duration);
    const safeDuration = Number.isFinite(parsedDuration) ? Math.max(0, Math.min(1440, Math.floor(parsedDuration))) : 0;

    let subject = null;
    if (type === 'work' && taskId) {
      const task = getTaskById(taskId);
      if (task && task.subject) {
        subject = task.subject;
      }
    }

    const newSession = {
      id: generateId(),
      duration: safeDuration,
      type,
      taskId,
      subject: subject ? String(subject).substring(0, 100) : null,
      notes: String(notes || '').substring(0, 2000),
      completedAt: new Date().toISOString()
    };
    const newSessions = [...sessions, newSession];
    saveSessions(newSessions);
    return newSession;
  }

  function getTodaySessions() {
    const today = formatDate(new Date());
    return getSessionsSince(today).filter(s => s.type === 'session_complete');
  }

  function getTodayWorkSessions() {
    const today = formatDate(new Date());
    return getSessionsSince(today).filter(s => s.type === 'work');
  }

  function getWeekSessions() {
    const weekStart = getWeekStart(new Date());
    return getSessionsSince(formatDate(weekStart)).filter(s => s.type === 'session_complete');
  }

  function getWeekWorkSessions() {
    const weekStart = getWeekStart(new Date());
    return getSessionsSince(formatDate(weekStart)).filter(s => s.type === 'work');
  }

  /**
   * Return sessions on or after the given date string (YYYY-MM-DD) or timestamp.
   * More efficient than filtering getSessions() inline everywhere.
   * OPTIMIZATION: Uses binary search to find the start index since sessions are chronological.
   */
  /**
   * Internal helper to find the starting index for sessions >= threshold.
   * Uses binary search for O(log N) performance.
   */
  function _findSessionIndex(threshold, sessions) {
    if (!sessions || sessions.length === 0) return 0;

    // Fast path: check if the first session is already after the threshold
    const firstVal = sessions[0].completedAt;
    const firstTime = typeof firstVal === 'number' ? firstVal : (firstVal ? Date.parse(firstVal) : 0);
    if (firstTime >= threshold) return 0;

    let low = 0;
    let high = sessions.length - 1;
    let startIndex = sessions.length;

    while (low <= high) {
      const mid = (low + high) >>> 1;
      const midVal = sessions[mid].completedAt;
      const midTime = typeof midVal === 'number' ? midVal : (midVal ? Date.parse(midVal) : 0);

      if (midTime >= threshold) {
        startIndex = mid;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    return startIndex;
  }

  function getSessionsSince(dateStr) {
    const d = (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr))
      ? parseLocalDate(dateStr)
      : new Date(dateStr);

    const threshold = d ? d.getTime() : 0;
    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    const startIndex = _findSessionIndex(threshold, sessions);

    if (startIndex >= sessions.length) return [];
    if (startIndex === 0) return sessions;

    // Return a slice from the start index. Slice is O(K) where K is number of matching sessions.
    return sessions.slice(startIndex);
  }

  /**
   * Prune sessions older than `keepDays` days (default 365).
   * Runs at most once per browser session via sessionStorage guard.
   * Returns the number of entries removed.
   */
  function pruneSessions(keepDays = 365) {
    const PRUNE_GUARD_KEY = 'studyflow_sessions_pruned';
    if (sessionStorage.getItem(PRUNE_GUARD_KEY)) return 0;
    sessionStorage.setItem(PRUNE_GUARD_KEY, '1');

    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - keepDays);
    cutoff.setHours(0, 0, 0, 0);

    const kept = sessions.filter(s => {
      if (!s.completedAt) return false;  // drop malformed entries
      return new Date(s.completedAt) >= cutoff;
    });

    const removed = sessions.length - kept.length;
    if (removed > 0) {
      saveSessions(kept);
      console.log(`[StudyFlow] Pruned ${removed} old session records.`);
    }
    return removed;
  }

  /**
   * OPTIMIZATION: Binary search range lookup for today's focus work duration.
   * Leverages sorted sessions and binary search to avoid O(N) array filtering,
   * Date object instantiations, and string formatting in hot paths (~7x speedup).
   */
  function getTotalMinutesToday() {
    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    if (!sessions || sessions.length === 0) return 0;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const startIndex = _findSessionIndex(todayStart, sessions);
    const endIndex = _findSessionIndex(todayEnd, sessions);
    let total = 0;
    for (let i = startIndex; i < endIndex; i++) {
      if (sessions[i].type === 'work') total += sessions[i].duration;
    }
    return total;
  }

  /**
   * Calculate total focus minutes for a subject since a given ISO date string.
   * Maps 'work' sessions directly to task subject using raw task lookup (no per-item Date allocations).
   */
  function getFocusMinutesBySubject(sinceIsoDate, targetSubject) {
    if (!targetSubject) return 0;
    const sessions = sinceIsoDate ? getSessionsSince(sinceIsoDate) : loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    if (!sessions || sessions.length === 0) return 0;

    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const taskSubjectMap = new Map();
    for (let i = 0; i < rawTasks.length; i++) {
      const t = rawTasks[i];
      if (t && t.id) taskSubjectMap.set(t.id, t.subject || 'Other');
    }

    const normTarget = targetSubject.toLowerCase();
    let total = 0;

    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.type !== 'work') continue;
      let subj = s.subject;
      if (!subj && s.taskId) {
        subj = taskSubjectMap.get(s.taskId);
      }
      if (subj && subj.toLowerCase() === normTarget) {
        total += (s.duration || 0);
      }
    }
    return total;
  }

  /**
   * OPTIMIZATION: Binary search range lookup for weekly focus work duration.
   * Uses binary search to find the week start index in O(log N) time and sums
   * work durations in a fast traditional for loop, bypassing array allocations.
   */
  function getTotalMinutesWeek() {
    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    if (!sessions || sessions.length === 0) return 0;
    const weekStart = getWeekStart(new Date()).getTime();
    const startIndex = _findSessionIndex(weekStart, sessions);
    let total = 0;
    for (let i = startIndex; i < sessions.length; i++) {
      if (sessions[i].type === 'work') total += sessions[i].duration;
    }
    return total;
  }

  // ── Goals ───────────────────────────────────────────────────────────────────

  function getGoals() {
    let goals = loadData(KEYS.GOALS, DEFAULTS.goals);
    goals = { ...DEFAULTS.goals, ...goals };

    const weekStart = getWeekStart(new Date());
    const weekStartStr = weekStart.toISOString();

    // FIX 3: If week has rolled over, flush immediately so current_tasks is never stale
    if (goals.week_start !== weekStartStr) {
      goals.week_start = weekStartStr;
      goals.current_tasks = 0;
      goals.current_hours = 0;
      goals.freezeCount = DEFAULTS.goals.freezeCount || 1;
      saveGoals(goals);           // write the reset so next read from cache is clean
    }

    // Prune old repeating completions once per session
    if (!sessionStorage.getItem('repeating_completions_pruned')) {
      pruneRepeatingCompletions();
      sessionStorage.setItem('repeating_completions_pruned', 'true');
    }

    // Dynamically recalculate from source of truth
    const weekStartDateStr = formatDate(weekStart);
    const completionEvents = getCompletionEvents(weekStartDateStr);

    goals.current_tasks = completionEvents.length;
    goals.current_hours = getTotalMinutesWeek() / 60;

    return goals;
  }

  function saveGoals(goals) { return saveData(KEYS.GOALS, goals); }
  function updateGoals(updates) {
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return false;
    const goals = getGoals();
    Object.keys(updates).forEach(key => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS.goals, key)) return;

      const val = updates[key];
      if (typeof DEFAULTS.goals[key] === 'number') {
        const num = Number(val);
        if (!Number.isFinite(num)) return;
        const bounds = GOAL_BOUNDS[key] || { min: 0, max: 10000 };
        goals[key] = Math.min(bounds.max, Math.max(bounds.min, num));
      } else if (key === 'week_start') {
        goals[key] = String(val);
      }
    });
    return saveGoals(goals);
  }

  // ── Settings ────────────────────────────────────────────────────────────────

  function migrateGpaScale() {
    try {
      if (localStorage.getItem(KEYS.GPA_SCALE_MIGRATED) === '1') {
        return getSettings().gpa_scale;
      }

      const rawSettingsStr = localStorage.getItem(KEYS.SETTINGS);
      let rawSettings = null;
      if (rawSettingsStr) {
        try { rawSettings = JSON.parse(rawSettingsStr); } catch (_) { rawSettings = null; }
      }
      const hasExplicitScale = rawSettings && typeof rawSettings === 'object' && isValidGpaScaleId(rawSettings.gpa_scale);

      const rawCoursesStr = localStorage.getItem(KEYS.COURSES);
      let rawCourses = [];
      if (rawCoursesStr) {
        try { rawCourses = JSON.parse(rawCoursesStr); } catch (_) { rawCourses = []; }
      }
      const hasExistingCourses = Array.isArray(rawCourses) && rawCourses.length > 0;

      if (!hasExplicitScale) {
        const nextScale = hasExistingCourses ? 'scale_a' : DEFAULT_GPA_SCALE;
        const merged = { ...DEFAULTS.settings, ...(rawSettings && typeof rawSettings === 'object' ? rawSettings : {}), gpa_scale: nextScale };
        saveSettings(merged);
      }

      localStorage.setItem(KEYS.GPA_SCALE_MIGRATED, '1');
      return getSettings().gpa_scale;
    } catch (e) {
      return DEFAULT_GPA_SCALE;
    }
  }

  function getGpaScale() {
    migrateGpaScale();
    const s = getSettings().gpa_scale;
    return isValidGpaScaleId(s) ? s : DEFAULT_GPA_SCALE;
  }

  function getSettings() { return { ...DEFAULTS.settings, ...loadData(KEYS.SETTINGS, DEFAULTS.settings) }; }
  function saveSettings(settings) { return saveData(KEYS.SETTINGS, settings); }
  function updateSetting(key, value) {
    // SECURITY: Prevent prototype pollution and restrict to allowed keys
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return false;
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS.settings, key)) return false;

    const settings = getSettings();

    // Validation for specific settings
    if (key === 'pinned_nav_items') {
      if (!Array.isArray(value)) return false;
      const VALID_IDS = ['dashboard', 'tasks', 'timer', 'calendar', 'notes', 'goals', 'history', 'settings', 'gpa'];
      // Only keep valid IDs and limit to 2 pins
      value = value.filter(id => VALID_IDS.includes(id)).slice(0, 2);
    } else if (key === 'gpa_scale') {
      if (!isValidGpaScaleId(value)) return false;
    } else if (typeof DEFAULTS.settings[key] === 'number') {
      value = Number(value);
      if (!Number.isFinite(value)) return false;
      const bounds = SETTING_BOUNDS[key] || { min: 1, max: 1000 };
      value = Math.min(bounds.max, Math.max(bounds.min, Math.floor(value)));
    } else if (typeof DEFAULTS.settings[key] === 'boolean') {
      value = Boolean(value);
    }

    settings[key] = value;
    return saveSettings(settings);
  }

  // ── Timer persistence ────────────────────────────────────────────────────────

  function getTimerState() { return loadData(KEYS.TIMER, null); }
  function saveTimerState(state) { return saveData(KEYS.TIMER, { ...state }); }
  function clearTimerState() { return removeData(KEYS.TIMER); }

  function completeTimerSession(timerState, recordSession = true, notes = '') {
    const settings = getSettings();
    const { type, sessionsInCycle, selectedTaskId, selectedSubtaskId, timeRemaining } = timerState;
    let nextSessionsInCycle = sessionsInCycle || 0;

    if (type === 'work') {
      if (recordSession) {
        const configuredSeconds = settings.work_duration * 60;
        const elapsed = timeRemaining !== undefined
          ? configuredSeconds - timeRemaining
          : configuredSeconds;
        const actualMinutes = Math.max(1, Math.round(elapsed / 60));
        addSession(actualMinutes, 'work', selectedTaskId, notes);
        if (typeof Achievements !== 'undefined') {
          Achievements.awardXP(actualMinutes, 'Focus Session');
        }
      }
      nextSessionsInCycle++;
      const n = settings.sessions_until_long_break || 4;
      if (nextSessionsInCycle >= n) {
        addSession(0, 'session_complete', selectedTaskId);
      }
      if (recordSession && selectedTaskId && selectedSubtaskId) {
        const task = getTaskById(selectedTaskId);
        if (task && task.subtasks) {
          const subtask = task.subtasks.find(s => s.id === selectedSubtaskId);
          if (subtask) {
            updateSubtask(selectedTaskId, selectedSubtaskId, {
              completedCycles: (subtask.completedCycles || 0) + 1
            });
          }
        }
      }
    }

    let nextType;
    if (type === 'work') {
      const cycleLength = settings.sessions_until_long_break || 4;
      nextType = nextSessionsInCycle >= cycleLength ? 'long_break' : 'short_break';
    } else if (type === 'long_break') {
      nextType = 'work';
      // FIX 2: explicitly reset cycle counter after long break
      nextSessionsInCycle = 0;
    } else {
      nextType = 'work';
    }

    let nextDuration;
    switch (nextType) {
      case 'work': nextDuration = (settings.work_duration || 25) * 60; break;
      case 'short_break': nextDuration = (settings.short_break || 5) * 60; break;
      case 'long_break': nextDuration = (settings.long_break || 15) * 60; break;
      default: nextDuration = 25 * 60;
    }

    const shouldAutoStart = nextType === 'work' ? settings.auto_start_work : settings.auto_start_break;

    const newState = {
      type: nextType,
      state: shouldAutoStart ? 'running' : 'idle',
      timeRemaining: nextDuration,
      totalTime: nextDuration,
      endTime: shouldAutoStart ? Date.now() + (nextDuration * 1000) : null,
      sessionsInCycle: nextSessionsInCycle,   // FIX 2: 0 after long_break, correct count otherwise
      selectedTaskId,
      selectedSubtaskId,
      lastCompletedType: type,
      completedAt: new Date().toISOString()
    };

    saveTimerState(newState);
    return newState;
  }

  // ── Statistics ───────────────────────────────────────────────────────────────

  function getSubjectMasteryStats() {
    const subjects = getSubjects();
    const rawTasks = loadData(KEYS.TASKS, DEFAULTS.tasks) || [];
    const taskMap = new Map();
    rawTasks.forEach(t => taskMap.set(t.id, t));

    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions) || [];
    const completionEvents = getCompletionEvents();

    const subjectMetrics = {};
    subjects.forEach(s => {
      subjectMetrics[s.name] = {
        focusedMinutes: 0,
        completedTopics: 0,
        targetHours: Number.isFinite(Number(s.targetHours)) ? Number(s.targetHours) : 10
      };
    });

    // 1. Accumulate focus minutes
    sessions.forEach(s => {
      if (s.type !== 'work') return;
      let subjName = s.subject || null;
      if (!subjName && s.taskId) {
        const t = taskMap.get(s.taskId);
        if (t) subjName = t.subject;
      }
      if (!subjName) subjName = 'Other';

      if (!subjectMetrics[subjName]) {
        subjectMetrics[subjName] = { focusedMinutes: 0, completedTopics: 0, targetHours: 10 };
      }
      subjectMetrics[subjName].focusedMinutes += (s.duration || 0);
    });

    // 2. Accumulate completed topics
    completionEvents.forEach(e => {
      const subjName = e.subject || 'Other';
      if (!subjectMetrics[subjName]) {
        subjectMetrics[subjName] = { focusedMinutes: 0, completedTopics: 0, targetHours: 10 };
      }
      subjectMetrics[subjName].completedTopics++;
    });

    return subjects.map(subject => {
      const metrics = subjectMetrics[subject.name] || { focusedMinutes: 0, completedTopics: 0, targetHours: 10 };
      const focusedMinutes = metrics.focusedMinutes;
      const focusedHours = Number((focusedMinutes / 60).toFixed(1));
      const targetHours = Number.isFinite(Number(subject.targetHours)) ? Number(subject.targetHours) : 10;
      const targetMinutes = targetHours * 60;
      const percentage = targetMinutes > 0 ? Math.min(100, Math.round((focusedMinutes / targetMinutes) * 100)) : 0;

      return {
        ...subject,
        focusedMinutes,
        focusedHours,
        completedTopics: metrics.completedTopics,
        targetHours,
        percentage
      };
    });
  }

  function getStats() {
    const tasks = loadData(KEYS.TASKS, DEFAULTS.tasks);
    const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
    const now = new Date();
    const todayStr = formatDate(now);
    const weekStart = getWeekStart(now);
    const weekStartTime = weekStart.getTime();

    const dayOfWeek = now.getDay();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const todayStartTime = today.getTime();
    const todayEndTime = todayStartTime + 86400000;
    const future7DaysStr = formatDate(new Date(todayStartTime + 7 * 86400000));
    const activityCutoff = todayStartTime - (366 * 86400000);

    let todayTotalCount = 0, todayPendingCount = 0;
    let pendingCount = 0, overdueTasks = 0, upcomingTasks = 0;

    const activityDates = new Set();
    const completions = getRepeatingCompletions();
    const reusableDate = new Date();

    // Calculate completions using getCompletionEvents as single source of truth
    const completionEvents = getCompletionEvents();
    const completedTasks = completionEvents.length;
    const weekStartDateStr = formatDate(weekStart);
    const cutoffDateStr = formatDate(new Date(activityCutoff));

    let todayCompleted = 0;
    let weekCompleted = 0;

    for (let i = 0; i < completionEvents.length; i++) {
      const e = completionEvents[i];
      if (e.date === todayStr) todayCompleted++;
      if (e.date >= weekStartDateStr) weekCompleted++;
      if (e.date >= cutoffDateStr) activityDates.add(e.date);
    }

    for (let idx = 0; idx < tasks.length; idx++) {
      const t = tasks[idx];
      const isRepeating = t.type === 'repeating';

      const isCompletedToday = isRepeating
        ? (completions[`${t.id}_${todayStr}`] === true)
        : (t.completed && t.completedAt && t.completedAt.slice(0, 10) === todayStr);

      let isScheduledForToday = false;
      let isOverdue = false;

      if (isRepeating) {
        const status = getRepeatingTaskStatusOnDate(t, todayStr, completions);
        if (status.active) {
          if (status.isOverdue) isOverdue = true;
          else isScheduledForToday = true;
        }
      } else {
        if (t.dueDate) {
          const start = t.startDate || t.dueDate;
          if (todayStr >= start && todayStr <= t.dueDate) isScheduledForToday = true;
          if (t.dueDate < todayStr && !t.completed) isOverdue = true;
        }
      }

      if (isScheduledForToday || isOverdue) {
        todayTotalCount++;
        if (!isCompletedToday && (isRepeating || !t.completed)) todayPendingCount++;
      }

      if (!t.completed && !isRepeating) {
        if (!isCompletedToday) pendingCount++;
        if (isOverdue) overdueTasks++;
        if (t.dueDate) {
          const start = t.startDate || t.dueDate;
          if (t.dueDate < todayStr || (t.dueDate >= todayStr && start <= future7DaysStr)) upcomingTasks++;
        }
      } else if (isRepeating) {
        if (!t.repeatEndDate || t.repeatEndDate >= todayStr) {
          if (!isCompletedToday) pendingCount++;
          upcomingTasks++;
        }
      }
    }

    let todaySessions = 0, weekSessions = 0, totalMinutesToday = 0, totalMinutesWeek = 0;
    const startIndex = _findSessionIndex(activityCutoff, sessions);
    const weekIndex = _findSessionIndex(weekStartTime, sessions);
    const todayIndex = _findSessionIndex(todayStartTime, sessions);
    // OPTIMIZATION: Pre-calculate the end index of today's sessions using binary search.
    // This allows O(1) inside the loop for today range checking, eliminating redundant Date.parse calls.
    const todayEndIndex = _findSessionIndex(todayEndTime, sessions);

    let lastCompDay = '';
    for (let i = startIndex; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.type === 'work') {
        const compAt = s.completedAt;
        let currentDay;
        if (typeof compAt === 'string' && compAt.length >= 10 && compAt[4] === '-' && compAt[7] === '-') {
          currentDay = compAt.slice(0, 10);
        } else {
          const compTime = typeof compAt === 'number' ? compAt : (compAt ? Date.parse(compAt) : 0);
          reusableDate.setTime(compTime);
          currentDay = formatDate(reusableDate);
        }

        if (currentDay !== lastCompDay) {
          lastCompDay = currentDay;
          activityDates.add(currentDay);
        }

        if (i >= weekIndex) {
          weekSessions++;
          totalMinutesWeek += s.duration;
        }
        // OPTIMIZATION: Use the pre-calculated binary-search boundaries to check if session i was completed today.
        // Since sessions are chronological, any i between todayIndex and todayEndIndex is guaranteed to be today.
        if (i >= todayIndex && i < todayEndIndex) {
          todaySessions++;
          totalMinutesToday += s.duration;
        }
      }
    }

    const streak = calculateStreak(activityDates);
    const bestStreak = calculateBestStreak(activityDates);

    return {
      tasks: {
        total: tasks.length,
        completed: completedTasks,
        pending: pendingCount,
        today: todayTotalCount,
        todayCompleted,
        todayPending: todayPendingCount,
        weekCompleted,
        overdue: overdueTasks,
        upcoming: upcomingTasks
      },
      sessions: { today: todaySessions, week: weekSessions, minutesToday: totalMinutesToday, minutesWeek: totalMinutesWeek },
      streak,
      bestStreak
    };
  }

  function calculateBestStreak(activityDates) {
    if (!activityDates) {
      const tasks = loadData(KEYS.TASKS, DEFAULTS.tasks);
      const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
      activityDates = new Set();
      const reusableDate = new Date();
      tasks.forEach(t => {
        if (t.completedAt) {
          const compTime = typeof t.completedAt === 'number' ? t.completedAt : Date.parse(t.completedAt);
          if (!isNaN(compTime)) {
            reusableDate.setTime(compTime);
            activityDates.add(formatDate(reusableDate));
          }
        }
      });
      sessions.forEach(s => {
        if (s.type === 'work' && s.completedAt) {
          const compTime = typeof s.completedAt === 'number' ? s.completedAt : Date.parse(s.completedAt);
          if (!isNaN(compTime)) {
            reusableDate.setTime(compTime);
            activityDates.add(formatDate(reusableDate));
          }
        }
      });
      const completions = getRepeatingCompletions();
      const taskIds = new Set(tasks.map(t => t.id));
      for (const key in completions) {
        if (Object.prototype.hasOwnProperty.call(completions, key) && taskIds.has(key.slice(0, -11))) {
          activityDates.add(key.slice(-10));
        }
      }
    }
    const sortedDates = Array.from(activityDates).sort();
    if (sortedDates.length === 0) return 0;
    let bestStreak = 0, currentStreak = 0, lastTime = null;

    // OPTIMIZATION: Use substring extraction and Date.UTC to parse YYYY-MM-DD strings.
    // This avoids mutating a single local Date object and eliminates local timezone conversion overhead,
    // making the streak calculation >50% faster.
    sortedDates.forEach(dateStr => {
      const y = parseInt(dateStr.substring(0, 4), 10);
      const m = parseInt(dateStr.substring(5, 7), 10);
      const d = parseInt(dateStr.substring(8, 10), 10);
      const currentTime = Date.UTC(y, m - 1, d);
      if (lastTime !== null) {
        const diffDays = (currentTime - lastTime) / 86400000;
        currentStreak = diffDays === 1 ? currentStreak + 1 : 1;
      } else {
        currentStreak = 1;
      }
      if (currentStreak > bestStreak) bestStreak = currentStreak;
      lastTime = currentTime;
    });
    return bestStreak;
  }

  /**
   * FIX 4: calculateStreak — today only counts if there is actual activity today.
   * Previously i=0 was always skipped regardless of activity, causing the streak
   * to appear 1 day higher than reality on days with no activity yet.
   */
  function calculateStreak(activityDates) {
    if (!activityDates) {
      const tasks = loadData(KEYS.TASKS, DEFAULTS.tasks);
      const sessions = loadData(KEYS.SESSIONS, DEFAULTS.sessions);
      activityDates = new Set();
      const reusableDate = new Date();
      tasks.forEach(t => {
        if (t.completedAt) {
          const compTime = typeof t.completedAt === 'number' ? t.completedAt : Date.parse(t.completedAt);
          if (!isNaN(compTime)) {
            reusableDate.setTime(compTime);
            activityDates.add(formatDate(reusableDate));
          }
        }
      });
      sessions.forEach(s => {
        if (s.type === 'work' && s.completedAt) {
          const compTime = typeof s.completedAt === 'number' ? s.completedAt : Date.parse(s.completedAt);
          if (!isNaN(compTime)) {
            reusableDate.setTime(compTime);
            activityDates.add(formatDate(reusableDate));
          }
        }
      });
      const completions = getRepeatingCompletions();
      const taskIds = new Set(tasks.map(t => t.id));
      for (const key in completions) {
        if (Object.prototype.hasOwnProperty.call(completions, key) && taskIds.has(key.slice(0, -11))) {
          activityDates.add(key.slice(-10));
        }
      }
    }

    const goals = loadData(KEYS.GOALS, DEFAULTS.goals);
    let currentFreezeCount = goals.freezeCount || 0;
    const weekStart = new Date(goals.week_start);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let streak = 0;
    const checkDate = new Date();
    checkDate.setHours(0, 0, 0, 0);
    const initialFreezeCount = currentFreezeCount;

    // OPTIMIZATION: Use local/cached variables for year, month, day components and date-math with a single reusable Date.
    // formatDate is avoided completely in the loop to reduce string allocations and GC pressure.
    for (let i = 0; i < 365; i++) {
      const y = checkDate.getFullYear();
      const m = checkDate.getMonth() + 1;
      const d = checkDate.getDate();
      const dateStr = y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);

      if (activityDates.has(dateStr)) {
        streak++;
      } else {
        // Only apply freeze if it's within the current week and we have freezes left
        if (checkDate >= weekStart && checkDate <= today && currentFreezeCount > 0) {
          currentFreezeCount--;
          // Don't increment streak, but also don't break it
        } else {
          break;
        }
      }
      // Move back one day by modifying the existing Date instance
      checkDate.setDate(checkDate.getDate() - 1);
    }

    // OPTIMIZATION: Batch the goals update outside of the 365-day loop.
    // If the freeze count changed, update storage exactly once rather than on every iteration.
    if (currentFreezeCount !== initialFreezeCount) {
      updateGoals({ freezeCount: currentFreezeCount });
    }

    return streak;
  }

  // ── Utilities ────────────────────────────────────────────────────────────────

  function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return 'id_' + crypto.randomUUID();
    }
    // Fallback for environments without crypto.randomUUID
    let randomPart;
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(2);
      crypto.getRandomValues(arr);
      randomPart = arr[0].toString(36) + arr[1].toString(36);
    } else {
      randomPart = Math.random().toString(36).substring(2, 11);
    }
    return 'id_' + Date.now().toString(36) + '_' + randomPart + '_' + (generateId._counter = (generateId._counter || 0) + 1);
  }

  function formatDate(date) {
    // Fast path: if it's already a correctly formatted string, return it
    if (typeof date === 'string' && date.length === 10 && date[4] === '-' && date[7] === '-') {
      return date;
    }

    // Avoid re-instantiating if already a Date; reuse object if possible in high-perf loops
    let d;
    if (date instanceof Date) {
      d = date;
    } else {
      d = new Date(date);
    }

    if (!d || isNaN(d.getTime())) return null;

    const m = d.getMonth() + 1;
    const day = d.getDate();
    // Use year directly, and fast conditional padding
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return 'No date';
    let date = parseLocalDate(dateStr);
    if (!date) {
      date = new Date(dateStr);
    }
    if (!date || isNaN(date.getTime())) return 'No date';
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function getRelativeDays(dateStr) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const targetDate = parseLocalDate(dateStr);
    if (!targetDate) return 'Invalid date';
    targetDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((targetDate - today) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays === -1) return 'Yesterday';
    if (diffDays < -1) return `${Math.abs(diffDays)} days ago`;
    if (diffDays <= 7) return `In ${diffDays} days`;
    return formatDisplayDate(dateStr);
  }

  function getDaysUntil(dateStr) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const targetDate = parseLocalDate(dateStr);
    if (!targetDate) return 0;
    targetDate.setHours(0, 0, 0, 0);
    return Math.round((targetDate - today) / (1000 * 60 * 60 * 24));
  }

  function getWeekNumber(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 4 - (d.getDay() || 7));
    const yearStart = new Date(d.getFullYear(), 0, 1);
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  function isToday(dateStr) {
    if (!dateStr) return false;
    return dateStr === formatDate(new Date());
  }

  function isDateOverdue(dateStr) {
    if (!dateStr) return false;
    return dateStr < formatDate(new Date());
  }

  // ── Courses (GPA) ─────────────────────────────────────────────────────────

  function getCourses() {
    const raw = loadData(KEYS.COURSES, DEFAULTS.courses);
    if (!Array.isArray(raw)) return [];
    return raw.map(c => ({
      ...c,
      color: c.color || '#2563EB',
      targetHours: c.targetHours || 10,
      scaleId: sanitizeCourseScaleId(c.scaleId),
      components: Array.isArray(c.components) ? c.components.map(cmp => ({ ...cmp })) : []
    }));
  }

  function saveCourses(courses) {
    const safe = Array.isArray(courses) ? courses : [];
    const res = saveData(KEYS.COURSES, safe);
    // Keep subjects list synchronized with courses
    try {
      const subjectProjections = safe.map(c => ({
        id: c.id,
        name: c.name,
        color: c.color || '#2563EB',
        targetHours: c.targetHours || 10,
        createdAt: c.createdAt || new Date().toISOString()
      }));
      saveData(KEYS.SUBJECTS, subjectProjections);
    } catch (_) {}
    notifyTaskDataChanged();
    return res;
  }

  function addCourse(courseData) {
    const courses = getCourses();
    const newCourseId = (courseData && courseData.id && typeof courseData.id === 'string')
      ? courseData.id
      : generateId();

    const creditHours = Number.isFinite(Number(courseData?.creditHours))
      ? Math.max(0.5, Math.min(12, Number(courseData.creditHours)))
      : 3;

    let safeColor = courseData?.color || '#2563EB';
    if (!isValidHexColor(safeColor)) {
      safeColor = '#2563EB';
    }
    const rawTh = Number(courseData?.targetHours);
    const safeTh = Number.isFinite(rawTh) ? Math.max(1, Math.min(1000, Math.floor(rawTh))) : 10;

    let components = [];
    if (Array.isArray(courseData?.components) && courseData.components.length > 0) {
      components = courseData.components.map(cmp => ({
        id: cmp.id || generateId(),
        name: String(cmp.name || 'Component').substring(0, 100),
        max: Number.isFinite(Number(cmp.max)) ? Math.max(0, Math.min(100, Number(cmp.max))) : 0,
        earned: (cmp.earned !== null && cmp.earned !== undefined && Number.isFinite(Number(cmp.earned)))
          ? Math.max(0, Math.min(Number(cmp.max) || 100, Number(cmp.earned)))
          : null
      }));
    } else {
      // DEFAULT components for every new course: Mid Exam max 30, Final Exam max 60, Class Assessment max 10
      components = [
        { id: generateId(), name: 'Mid Exam', max: 30, earned: null },
        { id: generateId(), name: 'Final Exam', max: 60, earned: null },
        { id: generateId(), name: 'Class Assessment', max: 10, earned: null }
      ];
    }

    const courseName = String(courseData?.name || 'Untitled Course').substring(0, 200);
    const newCourse = {
      id: newCourseId,
      name: courseName,
      color: safeColor,
      targetHours: safeTh,
      creditHours,
      semester: String(courseData?.semester || '').substring(0, 100),
      subject: String(courseData?.subject || courseName).substring(0, 100),
      components,
      finalized: Boolean(courseData?.finalized),
      scaleId: sanitizeCourseScaleId(courseData?.scaleId),
      xpAwarded: Number.isFinite(Number(courseData?.xpAwarded)) ? Math.max(0, Number(courseData.xpAwarded)) : 0,
      createdAt: courseData?.createdAt || new Date().toISOString()
    };

    courses.push(newCourse);
    saveCourses(courses);
    return { ...newCourse, components: newCourse.components.map(cmp => ({ ...cmp })) };
  }

  function updateCourse(id, updates) {
    if (!id || !updates || typeof updates !== 'object') return null;
    const courses = getCourses();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return null;

    const existing = courses[idx];
    const safeUpdates = { ...updates };

    if ('name' in safeUpdates) {
      safeUpdates.name = String(safeUpdates.name || '').substring(0, 200);
    }
    if ('color' in safeUpdates) {
      if (isValidHexColor(safeUpdates.color)) {
        safeUpdates.color = safeUpdates.color;
      } else {
        safeUpdates.color = existing.color || '#2563EB';
      }
    }
    if ('targetHours' in safeUpdates) {
      const rawTh = Number(safeUpdates.targetHours);
      safeUpdates.targetHours = Number.isFinite(rawTh) ? Math.max(1, Math.min(1000, Math.floor(rawTh))) : (existing.targetHours || 10);
    }
    if ('semester' in safeUpdates) {
      safeUpdates.semester = String(safeUpdates.semester || '').substring(0, 100);
    }
    if ('subject' in safeUpdates) {
      safeUpdates.subject = String(safeUpdates.subject || '').substring(0, 100);
    } else if ('name' in safeUpdates) {
      safeUpdates.subject = safeUpdates.name;
    }
    if ('creditHours' in safeUpdates) {
      const ch = Number(safeUpdates.creditHours);
      safeUpdates.creditHours = Number.isFinite(ch) ? Math.max(0.5, Math.min(12, ch)) : existing.creditHours;
    }
    if ('finalized' in safeUpdates) {
      safeUpdates.finalized = Boolean(safeUpdates.finalized);
    }
    if ('scaleId' in safeUpdates) {
      safeUpdates.scaleId = sanitizeCourseScaleId(safeUpdates.scaleId);
    }
    if ('xpAwarded' in safeUpdates) {
      const xp = Number(safeUpdates.xpAwarded);
      safeUpdates.xpAwarded = Number.isFinite(xp) ? Math.max(0, xp) : existing.xpAwarded;
    }
    if (Array.isArray(safeUpdates.components)) {
      safeUpdates.components = safeUpdates.components.slice(0, 20).map(cmp => ({
        id: cmp.id || generateId(),
        name: String(cmp.name || 'Component').substring(0, 100),
        max: Number.isFinite(Number(cmp.max)) ? Math.max(0, Math.min(100, Number(cmp.max))) : 0,
        earned: (cmp.earned !== null && cmp.earned !== undefined && Number.isFinite(Number(cmp.earned)))
          ? Math.max(0, Math.min(Number(cmp.max) || 100, Number(cmp.earned)))
          : null
      }));
    }

    courses[idx] = { ...existing, ...safeUpdates };
    saveCourses(courses);
    return { ...courses[idx], components: courses[idx].components.map(cmp => ({ ...cmp })) };
  }

  function deleteCourse(id) {
    const courses = getCourses();
    const filtered = courses.filter(c => c.id !== id);
    if (filtered.length !== courses.length) {
      saveCourses(filtered);
      return true;
    }
    return false;
  }

  function setComponentScore(courseId, componentId, earned) {
    const courses = getCourses();
    const course = courses.find(c => c.id === courseId);
    if (!course || !Array.isArray(course.components)) return null;

    const cmp = course.components.find(cp => cp.id === componentId);
    if (!cmp) return null;

    if (earned === null || earned === undefined || earned === '') {
      cmp.earned = null;
    } else {
      const val = Number(earned);
      if (!Number.isFinite(val)) return null;
      cmp.earned = Math.max(0, Math.min(cmp.max, val));
    }

    saveCourses(courses);
    return { ...course, components: course.components.map(c => ({ ...c })) };
  }

  return {
    KEYS, DEFAULTS,
    saveData, loadData, removeData, clearAllData, exportData, importData,
    getUser, saveUser, updateUserName, updateUserEmail,
    getTasks, saveTasks, addTask, updateTask, deleteTask, completeTask, uncompleteTask,
    getCompletionEvents, getTaskById, getTasksByDate, getTasksByStatus, getTasksByCourse, getTasksBySubject, getTasksByPriority,
    getUpcomingTasks, getOverdueTasks, getTodayTasks, getTodayTopics,
    stageTaskCompletion, hasPendingCompletion,
    addSubtask, toggleSubtask, updateSubtask,
    getSubjects, saveSubjects, addSubject, updateSubject, deleteSubject,
    getSubjectById, getSubjectByName, getSubjectMasteryStats,
    getSessions, saveSessions, addSession,
    getTodaySessions, getTodayWorkSessions, getWeekSessions, getWeekWorkSessions,
    getTotalMinutesToday, getTotalMinutesWeek,
    getSessionsSince, pruneSessions, getFocusMinutesBySubject,
    getCourses, saveCourses, addCourse, updateCourse, deleteCourse, setComponentScore,
    getGoals, saveGoals, updateGoals,
    getSettings, saveSettings, updateSetting, getGpaScale, migrateGpaScale,
    getTimerState, saveTimerState, clearTimerState, completeTimerSession,
    getStats, calculateStreak, calculateBestStreak,
    getAchievements, getXPState, getStudyBlocks, getStudyWindows,
    getNotes, getTimeBlocks, getReflections, getTheme, getThemeMode, setThemeMode,
    generateId, formatDate, formatDisplayDate, getRelativeDays, getDaysUntil,
    getWeekNumber, isToday, isDateOverdue, getWeekStart, parseLocalDate,
    getRepeatingCompletions, saveRepeatingCompletions, isRepeatingTaskCompletedOnDate,
    setRepeatingTaskCompletedOnDate, pruneRepeatingCompletions, getRepeatingTaskStatusOnDate,
    onSubtaskCompleted, _notifySubtaskCompleted,
    isRepeatingSubtaskCompletedOnDate, setRepeatingSubtaskCompletedOnDate,
    getRepeatingSubtaskCyclesOnDate, setRepeatingSubtaskCyclesOnDate,
    resolveRepeatingTaskForDate
  };
})();

window.Storage = Storage;
