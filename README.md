# StudyFlow

A simple, offline-capable study organizer built with vanilla HTML, CSS, and JavaScript. All data is stored locally in your browser - no backend required.

## Features

- 📊 **Dashboard** - Overview of tasks, progress, and streaks
- ✅ **Task Manager** - Add, edit, delete, and filter tasks with priorities
- 📅 **Calendar** - Monthly view with task indicators
- ⏱️ **Pomodoro Timer** - Work/break cycles with session tracking
- 🎯 **Goals** - Weekly task and study hour targets
- 🎓 **GPA Calculator** - Academic standing, semester & cumulative GPA, and what-if targets
- ⚙️ **Settings** - Customize courses, timer, and manage data

## Tech Stack

- **HTML5** - Semantic markup
- **CSS3** - Custom properties, dark mode, responsive design
- **JavaScript** - Vanilla ES6+, no frameworks
- **Storage** - localStorage API

## Getting Started

### Local Development

1. Clone the repository:
   ```bash
   git clone https://github.com/YOUR_USERNAME/studyflow.git
   cd studyflow
   ```

2. Open in browser:
   - Simply open `index.html` in your browser, OR
   - Use a local server: `python3 -m http.server 8000`

### Deploy

Upload to any static hosting service:
- GitHub Pages
- Netlify
- Vercel
- Cloudflare Pages

No build step required!

## Screenshots

### Dashboard
The main dashboard shows your daily stats, weekly progress, streak, and upcoming deadlines.

### Task Manager
Manage all your tasks with filters, search, and priority badges.

### Pomodoro Timer
Stay focused with the built-in Pomodoro timer featuring work/break cycles.

## Data Structure

All data is stored in localStorage under these keys:

```javascript
'studyflow_user'      // Profile settings
'studyflow_tasks'     // Task list
'studyflow_subjects'  // Subject / Course categories (synchronized)
'studyflow_sessions'  // Pomodoro sessions
'studyflow_goals'     // Weekly goals
'studyflow_settings'  // App settings
'studyflow_courses'   // Unified courses, credit hours, components, colors, and scores
```

## Features in Detail

### Task Management
- Create tasks with title, due date, priority, and course
- Filter by status (All/Pending/Completed)
- Filter by priority and course
- Real-time search
- Mark complete/incomplete with one click

### Pomodoro Timer
- Default: 25min work / 5min short break / 15min long break
- Configurable durations
- Sound notifications
- Session counter
- Keyboard shortcuts (Space: Start/Pause, R: Reset, S: Skip)

### Calendar
- Monthly grid view
- Task indicators on dates
- Click date to view/add tasks
- Navigate between months

### Goals
- Set weekly task completion target
- Set weekly study hours target
- Target cumulative GPA setting
- Daily progress breakdown
- Automatic weekly reset

### GPA Calculator
- Semester and cumulative credit-weighted GPA calculation
- Track assessment components with live running weights totaling 100
- "What do I need?" target breakdown on remaining points for in-progress courses
- Toggle to include in-progress projected course grades
- Focus hours tracked per unified course and academic unit

## Grading Scale & Course Defaults

### University Grading Scale Presets
Grading scales are defined centrally inside `js/gpa-utils.js` within the single `GRADING_SCALES` constant. Each preset has an `id`, `name`, `maxGp`, and `rows` (sorted descending by `min`):

- **`scale_b` (default for new installs) — `Scale B - A+ to Fx`**:
  | Marks | Letter | Grade Point | Label |
  |-------|--------|-------------|-------|
  | 90–100 | A+ | 4.00 | Excellent |
  | 85–89 | A | 4.00 | Excellent |
  | 80–84 | A- | 3.75 | Very Good |
  | 75–79 | B+ | 3.50 | Very Good |
  | 70–74 | B | 3.00 | Good |
  | 65–69 | B- | 2.75 | Good |
  | 60–64 | C+ | 2.50 | Satisfactory |
  | 50–59 | C | 2.00 | Satisfactory |
  | 45–49 | C- | 1.75 | Fair |
  | 40–44 | D | 1.00 | Poor |
  | 35–39 | Fx | 0.00 | Fail (final exam retake / re-exam eligible — *assumed*) |
  | 0–34 | F | 0.00 | Fail (*assumed*) |

- **`scale_a` (original scale, preserved for existing users on migration) — `Scale A - A to F`**:
  | Marks | Letter | Grade Point | Label |
  |-------|--------|-------------|-------|
  | 93–100 | A | 4.00 | Excellent |
  | 90–92 | A- | 3.70 | Excellent |
  | 87–89 | B+ | 3.30 | Very Good |
  | 83–86 | B | 3.00 | Good |
  | 80–82 | B- | 2.70 | Good |
  | 77–79 | C+ | 2.30 | Satisfactory |
  | 73–76 | C | 2.00 | Satisfactory |
  | 70–72 | C- | 1.70 | Fair |
  | 67–69 | D+ | 1.30 | Poor |
  | 63–66 | D | 1.00 | Poor |
  | 60–62 | D- | 0.70 | Very Poor |
  | 0–59 | F | 0.00 | Fail |

To add another grading scale, add a new key to `GRADING_SCALES` in `js/gpa-utils.js` with `{ id, name, maxGp, rows }` where each row is `{ min, gp, letter, label, fail }` sorted descending by `min` (set `fail: true` for any row with `gp: 0`). The global selector, per-course override dropdown, "What Do I Need?" targets, reference table, validation whitelist, and XP ratio mapping all read from this single constant automatically.

### Default Course Assessment Weights
Every newly created course initializes with standard default assessment components summing to 100:
- Mid Exam: 30 points
- Final Exam: 60 points
- Class Assessment: 10 points

Users can add, remove, rename, and adjust max point values inside the course modal editor at any time. Assessment weights must always sum to exactly 100 before saving. To change the default weights across new courses, adjust `addCourse` in `js/storage.js` and `openCourseModal` in `js/gpa.js`.

## Customization

### Colors
Edit `css/style.css` to change the color scheme:

```css
:root {
  --bg-primary: #030712;      /* Background */
  --primary: #2563EB;         /* Accent color */
  --text-primary: #F9FAFB;    /* Text color */
}
```

### Timer Defaults
Adjust in Settings or modify `js/storage.js`:

```javascript
const DEFAULTS = {
  settings: {
    work_duration: 25,
    short_break: 5,
    long_break: 15,
    sessions_until_long_break: 4
  }
};
```

## Browser Support

- Chrome (recommended)
- Firefox
- Safari
- Edge
- Any modern browser with ES6+ support

## License

MIT License - feel free to use and modify!

---

Built with ❤️ for students who want a simple, reliable study tracker.
