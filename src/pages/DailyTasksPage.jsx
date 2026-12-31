import Icon, { IconLabel, plainIconLabel } from '../components/common/Icon';
/**
 * Daily Tasks — /daily-tasks
 *
 * Separate from /tasks so existing single-task workflows remain untouched.
 * Features:
 *  - Employee view: Today's tasks + Previous pending tasks, 4-state progress
 *    (Pending, In Progress, Completed, On Hold) with mandatory reason + expected
 *    date for Pending/On Hold, work remarks, actual time spent, media/doc
 *    attachments, and direct Daily Work Report submission.
 *  - Bulk Assignment (Managers): Copy & paste task list parser, multi-row
 *    builder, multi-employee & department selection, default EOD deadline
 *    (19:00) with optional urgent completion time, automatic notifications.
 *  - Management Dashboard (Managers): Daily/Weekly/Monthly reports,
 *    employee-wise & department-wise breakdown, overdue & completion %,
 *    timestamps & actual time spent, quality rating & feedback, daily report
 *    status, and Carry Forward for previous pending tasks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { dailyTasksApi, uploadApi, describeError } from '../services/api';
import { useT } from '../i18n/LanguageContext';
import useTaskTranslation from '../hooks/useTaskTranslation';
import dailyTasksLocales, { taskControls } from '../i18n/dailyTasksLocales';
import { ref, onValue, db, socket } from '../services/realtime';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../components/common/toast';
// Copy / share / print / download, all formatting the report through one
// function so the printed copy cannot drift from the forwarded one.
import { copyReport, shareReport, printReport, downloadReport } from '../components/common/reportShare';
// The shared export row — CSV, Excel, PDF, Print — already used by the
// accounting reports. The dashboard builds the same { headers, rows } grid
// so a downloaded dashboard looks like every other download in the app.
import ExportButtons from '../components/common/reportExport';
import ReportingGateBanner from '../components/common/ReportingGateBanner';
import DailySopChecklist from '../components/tasks/DailySopChecklist';
import DailyKpiChecklist from '../components/tasks/DailyKpiChecklist';
import TaskDuplicateReview from '../components/tasks/TaskDuplicateReview';
import DeletedTaskHistory from '../components/tasks/DeletedTaskHistory';
import TaskCalendar from '../components/tasks/TaskCalendar';
import TaskChart from '../components/tasks/TaskChart';
import TaskScoreboard from '../components/tasks/TaskScoreboard';
import '../components/tasks/dailyTasks.css';
import { useTaskScope } from '../hooks/useTaskScope';
import DailyReportCards, { LedgerTotals, facts as ledgerFacts, pct } from '../components/tasks/DailyReportCards';
import '../components/tasks/reportCards.css';
import MyTodoList from '../components/tasks/MyTodoList';
import FullTaskReport from '../components/tasks/FullTaskReport';
import EmployeeMonthReport from '../components/tasks/EmployeeMonthReport';
import { LeaveBadge, niceDate, useLeaveOn, useLeaveWords } from '../components/tasks/LeaveInfo';
import { TASK_EXTRA_TEXT, put } from '../components/tasks/extraText';
import { VIEWS, inView, isCarried, isClosed, isRealTask } from '../utils/taskViews';

/*
 * Screen text, in one place, so the page can speak the language the user
 * picked. It had none of this before: every label was English written
 * straight into the markup, which is why Hindi users saw an English page.
 *
 */
const BASE_STRINGS = {
  title:           { en: '📌 Daily Tasks', hi: '📌 रोज़ के काम', hinglish: '📌 Daily Tasks' },
  assignBulk:      { en: '➕ Assign Tasks', hi: '➕ काम सौंपें', hinglish: '➕ Assign Tasks' },
  weeklyReport:    { en: '📄 Weekly / Monthly Report', hi: '📄 साप्ताहिक / मासिक रिपोर्ट', hinglish: '📄 Weekly / Monthly Report' },
  mgmtDash:        { en: '📊 Management Dashboard', hi: '📊 मैनेजमेंट डैशबोर्ड', hinglish: '📊 Management Dashboard' },
  submitReport:    { en: '📝 Submit Daily Report', hi: '📝 दैनिक रिपोर्ट भेजें', hinglish: '📝 Submit Daily Report' },
  addOwnTask:      { en: '✋ Add my own task', hi: '✋ अपना काम जोड़ें', hinglish: '✋ Add my own task' },
  addOwnPlain:     { en: 'Add my own task', hi: 'अपना काम जोड़ें', hinglish: 'Add my own task' },
  deleteSel:       { en: '🗑 Delete selected', hi: '🗑 चुने हुए मिटाएँ', hinglish: '🗑 Delete selected' },
  bCarriedHelp:    { en: 'Work from earlier days, oldest first.', hi: 'पिछले दिनों का काम, सबसे पुराना पहले।', hinglish: 'Work from earlier days, oldest first.' },
  carriedWord:     { en: 'Carried', hi: 'पिछला', hinglish: 'Carried' },
  bPendingHelp:    { en: 'Started, then blocked — each one has a reason.', hi: 'शुरू हुआ, फिर अटक गया — हर एक की वजह दर्ज है।', hinglish: 'Started, then blocked — each one has a reason.' },
  carryAllToday:   { en: '↪ Carry all forward to today', hi: '↪ सब आज में ले आएँ', hinglish: '↪ Carry all forward to today' },
  allDepts:        { en: 'All Departments', hi: 'सभी विभाग', hinglish: 'All Departments' },
  allEmps:         { en: 'All Employees', hi: 'सभी कर्मचारी', hinglish: 'All Employees' },
  todo:            { en: 'To do', hi: 'करना है', hinglish: 'To do' },
  completed:       { en: 'Completed', hi: 'पूरा हुआ', hinglish: 'Completed' },
  earlierDone:     { en: 'Show my earlier completed tasks', hi: 'मेरे पिछले पूरे हुए काम दिखाएँ', hinglish: 'Mere pichhle poore hue kaam dikhayein' },
  earlierDoneHelp: { en: 'What you finished on earlier days, newest first.', hi: 'पिछले दिनों में आपने जो पूरा किया, नया पहले।', hinglish: 'Pichhle dinon mein aapne jo poora kiya, naya pehle.' },
  noEarlierDone:   { en: 'Nothing completed in the last 30 days.', hi: 'पिछले 30 दिनों में कुछ पूरा नहीं हुआ।', hinglish: 'Pichhle 30 din mein kuch poora nahi hua.' },
  overdue:         { en: 'Overdue', hi: 'समय बीत गया', hinglish: 'Overdue' },
  overdueTag:      { en: '⏰ Overdue', hi: '⏰ समय बीत गया', hinglish: '⏰ Overdue' },
  urgent:          { en: '🔥 Urgent', hi: '🔥 ज़रूरी', hinglish: '🔥 Urgent' },
  addedByMe:       { en: '✋ Added by me', hi: '✋ मेरा जोड़ा हुआ', hinglish: '✋ Added by me' },
  approved:        { en: '✓ Approved', hi: '✓ मंज़ूर', hinglish: '✓ Approved' },
  carriedOver:     { en: 'Uncompleted tasks from earlier dates', hi: 'पिछली तारीख़ों के अधूरे काम', hinglish: 'Uncompleted tasks from earlier dates' },
  loadingTasks:    { en: 'Loading daily tasks…', hi: 'रोज़ के काम आ रहे हैं…', hinglish: 'Loading daily tasks…' },
  loadFailed:      { en: 'Tasks could not be loaded. Nothing is deleted — please try again.', hi: 'काम लोड नहीं हो पाए। कुछ भी डिलीट नहीं हुआ है — फिर कोशिश करें।', hinglish: 'Tasks load nahi ho paye. Kuch delete nahi hua hai — phir try karein.' },
  retry:           { en: 'Retry', hi: 'फिर कोशिश करें', hinglish: 'Phir try karein' },
  loading:         { en: 'Loading…', hi: 'लोड हो रहा है…', hinglish: 'Loading…' },
  refreshing:      { en: 'Refreshing dashboard…', hi: 'डैशबोर्ड ताज़ा हो रहा है…', hinglish: 'Refreshing dashboard…' },
  showAll:         { en: 'Show all', hi: 'सब दिखाएँ', hinglish: 'Show all' },
  hideAll:         { en: 'Hide all', hi: 'सब छिपाएँ', hinglish: 'Hide all' },
  passOn:          { en: '↳ Pass this on', hi: '↳ आगे सौंपें', hinglish: '↳ Pass this on' },
  passTo:          { en: 'Pass to', hi: 'किसे सौंपें', hinglish: 'Pass to' },
  chooseSomeone:   { en: 'Choose someone…', hi: 'किसी को चुनें…', hinglish: 'Choose someone…' },
  passNote:        { en: 'Anything to tell them (optional)', hi: 'कुछ कहना हो तो लिखें (ज़रूरी नहीं)', hinglish: 'Anything to tell them (optional)' },
  close:           { en: 'Close', hi: 'बंद करें', hinglish: 'Close' },
  clear:           { en: 'Clear', hi: 'साफ़ करें', hinglish: 'Clear' },
  remarksLbl:      { en: 'Remarks:', hi: 'टिप्पणी:', hinglish: 'Remarks:' },
  feedbackLbl:     { en: 'Feedback:', hi: 'फ़ीडबैक:', hinglish: 'Feedback:' },
  remarksProof:    { en: 'Remarks / Proof', hi: 'टिप्पणी / सबूत', hinglish: 'Remarks / Proof' },
  feedback:        { en: 'Feedback', hi: 'फ़ीडबैक', hinglish: 'Feedback' },
  dateReq:         { en: 'Date *', hi: 'तारीख़ *', hinglish: 'Date *' },
  listTitle:       { en: 'Task list title *', hi: 'सूची का नाम *', hinglish: 'Task list title *' },
  proofReq:        { en: 'Work proof required', hi: 'काम का सबूत ज़रूरी है', hinglish: 'Work proof required' },
  normal:          { en: 'Normal', hi: 'सामान्य', hinglish: 'Normal' },
  selByDept:       { en: 'Select by Department…', hi: 'विभाग से चुनें…', hinglish: 'Select by Department…' },
  selectAll:       { en: 'Select All', hi: 'सब चुनें', hinglish: 'Select All' },
  period:          { en: 'Period', hi: 'अवधि', hinglish: 'Period' },
  thisWeek:        { en: 'This week', hi: 'इस हफ़्ते', hinglish: 'This week' },
  thisMonth:       { en: 'This month', hi: 'इस महीने', hinglish: 'This month' },
  cancelledIn:     { en: 'Cancelled in this period', hi: 'इस अवधि में रद्द', hinglish: 'Cancelled in this period' },
  nothingFiled:    { en: 'Nothing filed yet.', hi: 'अभी कुछ दर्ज नहीं हुआ।', hinglish: 'Nothing filed yet.' },
  noTasksRange:    { en: 'No tasks in selected range.', hi: 'चुनी हुई अवधि में कोई काम नहीं।', hinglish: 'No tasks in selected range.' },
  copy:            { en: 'Copy', hi: 'कॉपी', hinglish: 'Copy' },
  share:           { en: 'Share', hi: 'भेजें', hinglish: 'Share' },
  print:           { en: 'Print', hi: 'प्रिंट', hinglish: 'Print' },
  download:        { en: 'Download', hi: 'डाउनलोड', hinglish: 'Download' },
  department:      { en: 'Department', hi: 'विभाग', hinglish: 'Department' },
  employee:        { en: 'Employee', hi: 'कर्मचारी', hinglish: 'Employee' },
  assigned:        { en: 'Assigned', hi: 'सौंपे गए', hinglish: 'Assigned' },
  pendingHold:     { en: 'Pending / Hold', hi: 'रुके हुए', hinglish: 'Pending / Hold' },
  pendingHold2:    { en: 'Pending/Hold', hi: 'रुके हुए', hinglish: 'Pending/Hold' },
  completionPc:    { en: 'Completion %', hi: 'पूर्णता %', hinglish: 'Completion %' },
  completion:      { en: 'Completion', hi: 'पूर्णता', hinglish: 'Completion' },
  timeSpent:       { en: 'Time Spent', hi: 'लगा समय', hinglish: 'Time Spent' },
  quality:         { en: 'Quality', hi: 'गुणवत्ता', hinglish: 'Quality' },
  dailyReport:     { en: 'Daily Report', hi: 'दैनिक रिपोर्ट', hinglish: 'Daily Report' },
  override:        { en: 'Override', hi: 'बदलें', hinglish: 'Override' },
  task:            { en: 'Task', hi: 'काम', hinglish: 'Task' },
  status:          { en: 'Status', hi: 'स्थिति', hinglish: 'Status' },
  timings:         { en: 'Timings', hi: 'समय', hinglish: 'Timings' },
  updateProg:      { en: 'Update Progress', hi: 'प्रगति बताएँ', hinglish: 'Update Progress' },
  carryFwdHelp:    { en: 'Carry forward all uncompleted tasks from earlier dates to today.', hi: 'पिछली तारीख़ों के सारे अधूरे काम आज में ले आएँ।', hinglish: 'Carry forward all uncompleted tasks from earlier dates to today.' },
};
const S = Object.fromEntries(Object.entries(BASE_STRINGS)
  .map(([key, value]) => [key, { ...value, ...dailyTasksLocales[key] }]));

const ADMIN_ROLES = new Set(['superadmin', 'admin', 'owner']);
const MANAGER_ROLES = new Set(['superadmin', 'admin', 'owner', 'manager', 'hr', 'floor_manager']);
// Use the same business clock for the selected day and deadline badges as the dashboard.
const BUSINESS_OFFSET_MS = (Number(import.meta.env.VITE_BUSINESS_UTC_OFFSET_MIN) || 330) * 60000;
const shopNow = () => new Date(Date.now() + BUSINESS_OFFSET_MS).toISOString();
const todayStr = () => shopNow().slice(0, 10);
const DEFAULT_EOD = '19:00';

/**
 * Where a task can stand.
 *
 * `todo` is a task nobody has answered yet, and is NOT one of the four the
 * employee picks from. Mind the word `pending`: here it means STARTED AND
 * BLOCKED, with a reason — "not yet begun" is `todo`.
 */
const STATUS_META = {
  todo:          { label: 'To do',         badge: '' },
  in_progress:   { label: 'In Progress',   badge: 'badge-blue' },
  completed:     { label: 'Completed',     badge: 'badge-green' },
  pending:       { label: 'Pending',       badge: 'badge-amber' },
  unknown: { label: 'Historical status unavailable', badge: '' },
  on_hold: { label: 'On Hold', badge: 'badge-amber' },
  not_completed: { label: 'Not Completed', badge: 'badge-red' },
  // Called off by a manager. Grey rather than red: it is not a failure of
  // the person it was assigned to, and should not read like one.
  cancelled:     { label: 'Cancelled',     badge: '' },
};

const TASK_LABELS = {
  scoreboard: { en: 'My Scoreboard', hi: 'मेरा स्कोरबोर्ड', hinglish: 'My Scoreboard', gu: 'મારું સ્કોરબોર્ડ', mr: 'माझा स्कोअरबोर्ड', mwr: 'म्हारो स्कोरबोर्ड' },
  v_all: { en: 'All Tasks', hi: 'सभी काम', hinglish: 'All Tasks', gu: 'બધાં કામ', mr: 'सर्व कामे', mwr: 'सगळा काम' },
  v_carried: { en: 'Open Carry Forward', hi: 'आगे बढ़े काम', hinglish: 'Open Carry Forward', gu: 'આગળ ગયેલાં', mr: 'पुढे गेलेली', mwr: 'आगै गयोड़ा' },
  v_completed: { en: 'Completed', hi: 'पूरे हुए', hinglish: 'Completed', gu: 'પૂર્ણ', mr: 'पूर्ण', mwr: 'पूरा' },
  v_balance: { en: 'Balance', hi: 'बाकी काम', hinglish: 'Balance', gu: 'બાકી', mr: 'बाकी', mwr: 'बाकी' },
  v_cancelled: { en: 'Cancelled', hi: 'रद्द', hinglish: 'Cancelled', gu: 'રદ', mr: 'रद्द', mwr: 'रद्द' },
  v_in_progress: { en: 'In Progress', hi: 'काम जारी', hinglish: 'In Progress' },
  e_in_progress: { en: 'No tasks in progress.', hi: 'कोई काम जारी नहीं।', hinglish: 'Koi task in progress nahi.' },
  v_not_completed: { en: 'Not completed (legacy)', hi: 'पूरा नहीं हुआ', hinglish: 'Not completed (legacy)' },
  e_not_completed: { en: 'No tasks marked not completed.', hi: 'कोई अधूरा काम नहीं।', hinglish: 'Koi task not completed nahi.' },
  v_on_hold: { en: 'On Hold', hi: 'स्थगित', hinglish: 'On Hold' },
  e_on_hold: { en: 'No tasks on hold.', hi: 'कोई काम स्थगित नहीं।', hinglish: 'Koi task hold par nahi.' },
  v_pending: { en: 'Pending', hi: 'रुके हुए', hinglish: 'Pending', gu: 'અટકેલાં', mr: 'अडलेली', mwr: 'अटक्योड़ा' },
  e_all: { en: 'No tasks for this day.', hi: 'इस दिन कोई काम नहीं।', hinglish: 'Is din koi task nahi.', gu: 'આ દિવસે કોઈ કામ નથી.', mr: 'या दिवशी काम नाही.', mwr: 'इण दिन कोई काम कोनी।' },
  e_allDone: { en: 'Everything is done. See the Completed section.', hi: 'सब काम पूरे हो गए। पूरे हुए वाले भाग में देखें।', hinglish: 'Sab kaam poore ho gaye. Completed section mein dekhein.', gu: 'બધાં કામ પૂરાં થયાં. પૂર્ણ વિભાગમાં જુઓ.', mr: 'सर्व कामे पूर्ण झाली. पूर्ण विभागात पहा.', mwr: 'सगळा काम पूरा हुग्या। पूरा वाळा भाग में देखो।' },
  e_carried: { en: 'Nothing carried over from earlier days.', hi: 'पिछले दिनों का कुछ बाकी नहीं।', hinglish: 'Pichhle dino ka kuch carry forward nahi hai.', gu: 'આગલા દિવસોનું કંઈ બાકી નથી.', mr: 'मागील दिवसांचे काही बाकी नाही.', mwr: 'पाछला दिनां रो कीं बाकी कोनी।' },
  e_completed: { en: 'Nothing finished on this day yet.', hi: 'इस दिन अभी कुछ पूरा नहीं हुआ।', hinglish: 'Is din abhi kuch complete nahi hua.', gu: 'આ દિવસે હજી કંઈ પૂર્ણ થયું નથી.', mr: 'या दिवशी अजून काही पूर्ण नाही.', mwr: 'इण दिन अबार तांई कीं पूरो कोनी हुयो।' },
  e_balance: { en: 'Nothing left to do.', hi: 'कोई काम बाकी नहीं।', hinglish: 'Koi kaam baaki nahi.', gu: 'કોઈ કામ બાકી નથી.', mr: 'काहीही बाकी नाही.', mwr: 'कोई काम बाकी कोनी।' },
  e_cancelled: { en: 'Nothing was cancelled.', hi: 'कुछ रद्द नहीं हुआ।', hinglish: 'Kuch cancel nahi hua.', gu: 'કંઈ રદ થયું નથી.', mr: 'काही रद्द नाही.', mwr: 'कीं रद्द कोनी हुयो।' },
  e_pending: { en: 'Nothing is stuck.', hi: 'कुछ भी अटका नहीं है।', hinglish: 'Kuch bhi ruka nahi hai.', gu: 'કંઈ અટક્યું નથી.', mr: 'काही अडलेले नाही.', mwr: 'कीं अटक्यो कोनी।' },
  h_balance: { en: 'Everything still left to finish, including carried and stuck work.', hi: 'जो भी काम बाकी है, आगे बढ़े और रुके काम समेत।', hinglish: 'Jo bhi kaam baaki hai, carry forward aur ruke kaam ke saath.', gu: 'જે કામ બાકી છે તે બધું, આગળ ગયેલાં અને અટકેલાં સહિત.', mr: 'बाकी असलेले सर्व काम, पुढे गेलेले आणि अडलेले धरून.', mwr: 'जको काम बाकी है सगळो, आगै गयो अर अटक्यो भी।' },
  oneDay: { en: 'Carried forward for 1 day', hi: '1 दिन से आगे बढ़ रहा है', hinglish: '1 din se carry forward', gu: '1 દિવસથી આગળ જાય છે', mr: '1 दिवसापासून पुढे', mwr: '1 दिन सूं आगै जावै' },
  manyDays: { en: 'Carried forward for {n} days', hi: '{n} दिन से आगे बढ़ रहा है', hinglish: '{n} din se carry forward', gu: '{n} દિવસથી આગળ જાય છે', mr: '{n} दिवसांपासून पुढे', mwr: '{n} दिन सूं आगै जावै' },
  teamTasks: { en: 'Team Tasks', hi: 'टीम के काम', gu: 'ટીમનાં કામ', mr: 'संघाची कामे', mwr: 'टीम रा काम' },
  teamMember: { en: 'Team member', hi: 'टीम का सदस्य', gu: 'ટીમના સભ્ય', mr: 'संघाचा सदस्य', mwr: 'टीम रो सदस्य' },
  allTeamMembers: { en: 'All reporting team members', hi: 'रिपोर्ट करने वाले सभी सदस्य', gu: 'રિપોર્ટ કરતા બધા સભ્યો', mr: 'अहवाल देणारे सर्व सदस्य', mwr: 'रिपोर्ट करण वाला सगळा सदस्य' },
  todo: { en: 'To do', hi: 'करना है', gu: 'કરવાનું', mr: 'करायचे', mwr: 'करणो है' },
  in_progress: { en: 'In Progress', hi: 'काम जारी है', gu: 'કામ ચાલુ છે', mr: 'काम सुरू आहे', mwr: 'काम चालू है' },
  completed: { en: 'Completed', hi: 'पूरा', gu: 'પૂર્ણ', mr: 'पूर्ण', mwr: 'पूरो' },
  pending: { en: 'Pending', hi: 'रुका हुआ', gu: 'અટકેલું', mr: 'अडलेले', mwr: 'अटक्यो' },
  unknown: { en: 'Historical status unavailable', hi: 'पुरानी स्थिति उपलब्ध नहीं', hinglish: 'Historical status unavailable' },
  on_hold: { en: 'On Hold', hi: 'स्थगित', hinglish: 'On Hold' },
  not_completed: { en: 'Not Completed', hi: 'पूरा नहीं हुआ', gu: 'પૂર્ણ થયું નથી', mr: 'पूर्ण झाले नाही', mwr: 'पूरो कोनी हुयो' },
  cancelled: { en: 'Cancelled', hi: 'रद्द', gu: 'રદ', mr: 'रद्द', mwr: 'रद्द' },
  start: { en: 'Start', hi: 'शुरू करें', gu: 'શરૂ કરો', mr: 'सुरू करा', mwr: 'शुरू करो' },
  passOn: { en: 'Pass on', hi: 'आगे सौंपें', gu: 'આગળ સોંપો', mr: 'पुढे सोपवा', mwr: 'आगै सौंपो' },
  passedOn: { en: 'Passed on', hi: 'आगे सौंपा गया', gu: 'આગળ સોંપ્યું', mr: 'पुढे सोपवले', mwr: 'आगै सौंप दियो' },
  heldUp: { en: 'Held up by', hi: 'रुकने की वजह', gu: 'અટકવાનું કારણ', mr: 'अडण्याचे कारण', mwr: 'अटकण री वजह' },
  reason: { en: 'Reason', hi: 'कारण', gu: 'કારણ', mr: 'कारण', mwr: 'कारण' },
  original: { en: 'Show original task text', hi: 'मूल काम का विवरण देखें', gu: 'મૂળ લખાણ બતાવો', mr: 'मूळ मजकूर दाखवा', mwr: 'असली लिखाण दिखाओ' },
  translate: { en: 'Translate task text', hi: 'काम का अनुवाद करें', gu: 'કામનું લખાણ અનુવાદિત કરો', mr: 'कामाचा मजकूर भाषांतरित करा', mwr: 'काम रो अनुवाद करो' },
  translating: { en: 'Translating task text…', hi: 'काम का अनुवाद हो रहा है…', gu: 'કામનો અનુવાદ થઈ રહ્યો છે…', mr: 'कामाचे भाषांतर होत आहे…', mwr: 'काम रो अनुवाद होवै है…' },
  retry: { en: 'Retry', hi: 'फिर कोशिश करें', gu: 'ફરી પ્રયાસ કરો', mr: 'पुन्हा प्रयत्न करा', mwr: 'फेर कोशिश करो' },
  translateError: { en: 'Some task text could not be translated.', hi: 'कुछ कामों का अनुवाद नहीं हो सका।', gu: 'કેટલાક કામનો અનુવાદ થઈ શક્યો નથી.', mr: 'काही कामांचे भाषांतर होऊ शकले नाही.', mwr: 'कई कामां रो अनुवाद कोनी हुयो।' },
  subtitle: { en: 'Manage daily work, progress and reporting', hi: 'रोज़ के काम सौंपें, प्रगति और सबूत देखें, और दिन के अंत की रिपोर्ट भेजें।', gu: 'રોજનાં કામ સોંપો, પ્રગતિ અને પુરાવા જુઓ, અને દિવસનો અહેવાલ મોકલો.', mr: 'रोजची कामे सोपवा, प्रगती व पुरावे पाहा आणि दिवसाचा अहवाल पाठवा.', mwr: 'रोज रा काम सौंपो, प्रगति अर सबूत देखो, अर दिन री रिपोर्ट भेजो।' },
  show: { en: 'Show', hi: 'दिखाएँ', gu: 'બતાવો', mr: 'दाखवा', mwr: 'दिखाओ' },
  hide: { en: 'Hide', hi: 'छिपाएँ', gu: 'છુપાવો', mr: 'लपवा', mwr: 'छुपाओ' },
  doneOf: { en: '{done} of {total} done', hi: '{total} में से {done} पूरे', gu: '{total}માંથી {done} પૂરાં', mr: '{total} पैकी {done} पूर्ण', mwr: '{total} में सूं {done} पूरा' },
  from: { en: 'From', hi: 'से', gu: 'થી', mr: 'पासून', mwr: 'सूं' },
  due: { en: 'Due', hi: 'समय सीमा', gu: 'સમયમર્યાદા', mr: 'मुदत', mwr: 'मियाद' },
  assignedAt: { en: 'Assigned', hi: 'सौंपा', gu: 'સોંપ્યું', mr: 'सोपवले', mwr: 'सौंप्यो' },
  startedAt: { en: 'Started', hi: 'शुरू हुआ', gu: 'શરૂ થયું', mr: 'सुरू झाले', mwr: 'शुरू हुयो' },
  doneAt: { en: 'Done', hi: 'पूरा हुआ', gu: 'પૂરું થયું', mr: 'पूर्ण झाले', mwr: 'पूरो हुयो' },
  minutes: { en: 'min', hi: 'मिनट', gu: 'મિનિટ', mr: 'मिनिटे', mwr: 'मिनट' },
  expected: { en: 'Expected', hi: 'अपेक्षित', gu: 'અપેક્ષિત', mr: 'अपेक्षित', mwr: 'उम्मीद' },
  proofNeeded: { en: 'Proof needed', hi: 'सबूत चाहिए', gu: 'પુરાવો જરૂરી', mr: 'पुरावा आवश्यक', mwr: 'सबूत जरूरी' },
};
/**
 * How many days a task has been going, counted from the day it was first
 * asked for rather than from the carry count.
 *
 * The count only moves on a day somebody runs the carry-forward. The date
 * does not need anybody, so a task that sat through a week where nobody
 * ran it still reads seven days rather than one.
 */
function daysRolling(x, today) {
  const from = x.originalDate || x.carriedFromDate || x.date;
  if (!from || !today) return 0;
  const completed = x.completedAt ? new Date(Number(x.completedAt) + BUSINESS_OFFSET_MS) : null;
  const end = x.status === 'completed' && completed && Number.isFinite(completed.getTime())
    ? completed.toISOString().slice(0, 10) : today;
  const d = Math.round((new Date(end) - new Date(from)) / 86400000);
  return Number.isFinite(d) && d > 0 ? d : 0;
}

/** The four the employee answers with, in the order they are offered. */
const OUTCOMES = ['completed', 'in_progress', 'pending', 'on_hold', 'not_completed'];
/** The two that mean the work did not happen, and must say why. */
const NEEDS_REASON = ['pending', 'on_hold', 'not_completed'];

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function isOverdue(tk, today, nowTime) {
  if (!tk || isClosed(tk)) return false;
  const dl = tk.deadlineDate || tk.date;
  if (!dl) return false;
  if (dl < today) return true;
  if (dl === today && tk.deadlineTime) {
    return nowTime > tk.deadlineTime;
  }
  return false;
}

export const DAY_OPENS_UPTO = 8;

export function listsStartOpen({ total, filtered }) {
  if (filtered) return true;
  return total <= DAY_OPENS_UPTO;
}

export function groupTasksByList(tasks) {
  const groups = [];
  const byId = new Map();
  for (const tk of tasks || []) {
    const key = tk.listId || null;
    let g = byId.get(key);
    if (!g) {
      g = { listId: key, listTitle: key ? (tk.listTitle || 'Assigned tasks') : null, tasks: [] };
      byId.set(key, g);
      groups.push(g);
    }
    g.tasks.push(tk);
  }
  const rank = (t) => (t.listOrder == null ? Number.MAX_SAFE_INTEGER : Number(t.listOrder));
  groups.forEach((g) => g.tasks.sort((a, b) => rank(a) - rank(b)));
  // The ungrouped pile last, whatever order the server sent things in.
  groups.sort((a, b) => (a.listId ? 0 : 1) - (b.listId ? 0 : 1));
  return groups;
}

export function parseTaskLines(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^(?:\s*(?:[-*•]+|\d+[.)]|\[[ xX]?\]))+\s*/, '').trim())
    .filter(Boolean);
}

export default function DailyTasksPage() {
  const t = useT(S);
  const { profile, user } = useAuth();
  const isMgr = !!(profile && (MANAGER_ROLES.has(profile.role) || profile.permissions?.tasks?.manage));
  const isAdmin = ADMIN_ROLES.has(profile?.role);
  const extra = useT(TASK_EXTRA_TEXT);
  // Who I am, for "is this task mine to pass on?" — the same test the
  // server applies, so no button is offered that it will refuse.
  const myId = (profile && profile.id) || (user && user.uid) || null;

  const [tab, setTab] = useState('my'); // 'my' | 'assign' | 'dashboard'
  // Tasks ticked for deletion. Ids rather than objects, so a list that
  // reloads underneath does not resurrect a stale copy of a task.
  const [pickedIds, setPickedIds] = useState([]);
  const [date, setDate] = useState(todayStr());
  /*
   * Which pile of work is on screen.
   *
   * This used to be a status dropdown that went back to the server on
   * every change, so you could not see how many were stuck without
   * first asking for them. Everything for the day is fetched once now
   * and split here, which makes the counts on the tabs possible.
   */
  const [bucket, setBucket] = useState('all');
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);
  const [chartHidden, setChartHidden] = useState(false);
  /*
   * My completed work from earlier days.
   *
   * The day's fetch is one date plus whatever is still open from before it,
   * so a finished task leaves the screen the moment the date moves on. The
   * person who did it then has no way to see it again short of stepping back
   * through the calendar a day at a time, guessing which day it was on.
   *
   * null means not asked for yet. It is a second request, made only when
   * somebody opens Done and asks, because most people want today.
   */
  const [earlier, setEarlier] = useState(null);
  const [earlierLoading, setEarlierLoading] = useState(false);
  const [addingMine, setAddingMine] = useState(false);

  /*
   * Thirty days back from the day on screen, mine only, completed only.
   *
   * assignedTo is sent for a manager, whose unfiltered list is the whole
   * company — "my completed tasks" has to mean the person asking. A
   * non-manager is already scoped to themselves by the server and the
   * parameter is ignored there.
   */
  async function loadEarlierDone() {
    setEarlierLoading(true);
    try {
      const to = date;
      const from = new Date(new Date(`${date}T00:00:00Z`).getTime() - 29 * 86400000)
        .toISOString().slice(0, 10);
      const params = { from, to, status: 'completed' };
      if (myId) params.assignedTo = myId;
      const res = await dailyTasksApi.list(params);
      // The day on screen is already listed above; this is what came before.
      const rows = (res?.tasks || []).filter((x) => x.date !== date);
      rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      setEarlier(rows);
    } catch {
      setEarlier([]);
    } finally {
      setEarlierLoading(false);
    }
  }
  // listId -> true/false, set only for headings the user has clicked.
  // Anything untouched follows the default for the size of the day, so
  // the day's shape keeps deciding until somebody overrides it.
  const [openOverride, setOpenOverride] = useState({});
  const [empFilter, setEmpFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [teamMembers, setTeamMembers] = useState([]);
  const isTeamView = tab === 'team';
  const isTaskList = tab === 'my' || isTeamView;

  // Clear the per-heading overrides whenever the day on screen changes.
  // Yesterday's "I opened that one" should not decide what today's lists
  // do, and a key collision between two days' lists would be invisible.
  useEffect(() => { setOpenOverride({}); }, [date, bucket, empFilter, deptFilter, isTeamView, teamFilter]);
  // The earlier-completed list is read relative to the day on screen, so it
  // is dropped when that day moves. Showing one day's history under another
  // day's heading is worse than showing none.
  useEffect(() => { setEarlier(null); }, [date, myId]);

  const [tasks, setTasks] = useState([]);
  const [previousPending, setPreviousPending] = useState([]);
  const [dailyLedger, setDailyLedger] = useState(null);
  const [routineRows, setRoutineRows] = useState([]);
  // Work a senior passed to me. They answer for it, so it is on their count.
  const [passedRows, setPassedRows] = useState([]);
  const [loading, setLoading] = useState(true);
  // The list on screen never arrived, which is not the same as an empty day.
  const [loadFailed, setLoadFailed] = useState(false);
  const listShown = useRef(false);
  // The calendar waits for the list, then follows changes made to the work.
  const [calendarOn, setCalendarOn] = useState(false);
  const [taskChanges, setTaskChanges] = useState(0);
  const [usersMap, setUsersMap] = useState({});

  // Modals
  const [updatingTask, setUpdatingTask] = useState(null);
  const [feedbackTask, setFeedbackTask] = useState(null);
  const [editingTask, setEditingTask] = useState(null);
  const [reviewingTask, setReviewingTask] = useState(null);
  const [delegatingTask, setDelegatingTask] = useState(null);
  const [addingToList, setAddingToList] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);

  // Dashboard state
  const [period, setPeriod] = useState('daily');
  // Both ends of a custom range. Empty means "not chosen yet"; the
  // server falls back to the single day rather than the whole table.
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [dashData, setDashData] = useState({ summary: {}, employees: [], departments: [] });
  const [dashLoading, setDashLoading] = useState(false);

  // Subscribe to users list for multi-employee / department picker
  useEffect(() => {
    const unsub = onValue(ref(db, 'mpw/users'), (snap) => setUsersMap(snap.val() || {}));
    return () => unsub();
  }, []);

  const maySee = useTaskScope(isMgr);
  const staffList = useMemo(() => (
    Object.entries(usersMap || {})
      .map(([uid, u]) => ({ uid, ...u }))
      .filter((u) => u.active !== false && u.role !== 'pending' && u.role !== 'customer' && maySee(u.uid))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
  ), [usersMap, maySee]);

  const departments = useMemo(() => (
    Array.from(new Set(staffList.map((u) => u.department).filter(Boolean))).sort()
  ), [staffList]);

  const filteredStaff = useMemo(() => (
    deptFilter ? staffList.filter((u) => u.department === deptFilter) : staffList
  ), [staffList, deptFilter]);

  const taskRequest = useRef(0);
  const dashboardRequest = useRef(0);
  const loadTasks = useCallback(async (showLoading = false) => {
    const request = ++taskRequest.current;
    if (showLoading) { listShown.current = false; setLoadFailed(false); setLoading(true); setDailyLedger(null); setTasks([]); setPreviousPending([]); setRoutineRows([]); setPassedRows([]); }
    try {
      // No status here on purpose: the tabs split what comes back, and a
      // tab cannot show a count for work it never asked for.
      const params = { date, includePreviousPending: 1 };
      if (isTeamView) {
        params.scope = 'team';
        if (teamFilter) params.assignedTo = teamFilter;
      } else {
        if (isMgr && empFilter) params.assignedTo = empFilter;
        if (isMgr && deptFilter) params.department = deptFilter;
      }
      const res = await dailyTasksApi.list(params);
      if (request !== taskRequest.current) return;
      setTasks([...(res?.tasks || []), ...(res?.completedPrevious || [])].filter(task => !task.passedToMe));
      setPassedRows([...(res?.tasks || []), ...(res?.routineTasks || [])].filter(task => task.passedToMe));
      setDailyLedger(res?.ledger || null);
      setRoutineRows((res?.routineTasks || []).filter(task => !task.passedToMe));
      setPreviousPending(res?.previousPending || []);
      setTeamMembers(res?.teamMembers || []);
      listShown.current = true;
      setLoadFailed(false);
      if (!showLoading) setTaskChanges((n) => n + 1);
    } catch (e) {
      if (request !== taskRequest.current) return;
      if (isTeamView && e?.response?.status === 403) {
        setTasks([]);
        setPreviousPending([]);
        setTeamFilter('');
        setTab('my');
      } else if (!listShown.current) {
        setLoadFailed(true);
      }
      if (showLoading) {
        showToast(e?.response?.data?.error || 'Failed to load daily tasks', 'error');
      }
    } finally {
      if (request === taskRequest.current) { setLoading(false); setCalendarOn(true); }
    }
  }, [date, isMgr, empFilter, deptFilter, isTeamView, teamFilter]);

  const loadDashboard = useCallback(async (showLoading = false) => {
    if (!isMgr) return;
    const request = ++dashboardRequest.current;
    if (showLoading) { setDashLoading(true); setDashData(null); }
    try {
      const params = { period, date };
      if (period === 'custom') {
        if (customFrom) params.from = customFrom;
        if (customTo) params.to = customTo;
      }
      if (deptFilter) params.department = deptFilter;
      if (empFilter) params.assignedTo = empFilter;
      const res = await dailyTasksApi.dashboard(params);
      if (request !== dashboardRequest.current) return;
      setDashData(res || { summary: {}, employees: [], departments: [] });
    } catch {
      if (showLoading && request === dashboardRequest.current) {
        setDashData({ summary: {}, employees: [], departments: [] });
      }
    } finally {
      if (request === dashboardRequest.current) setDashLoading(false);
    }
  }, [isMgr, period, date, deptFilter, empFilter, customFrom, customTo]);

  useEffect(() => {
    loadTasks(true);
    return () => { taskRequest.current += 1; };
  }, [loadTasks]);
  useEffect(() => {
    if (tab !== 'dashboard' || !isMgr) return;
    loadDashboard(true);
    return () => { dashboardRequest.current += 1; };
  }, [tab, isMgr, loadDashboard]);

  // This screen already has a date-scoped list API. Listen for changes
  // without also fetching the collection through onValue.
  useEffect(() => {
    let timer;
    const scheduleRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        loadTasks();
        if (tab === 'dashboard' && isMgr) loadDashboard();
      }, 80);
    };
    const onChange = ({ path } = {}) => {
      if (/^(?:mpw\/)?(?:dailyTasks|users)(?:\/|$)/.test(path || '')) scheduleRefresh();
    };
    socket.on('data:change', onChange);
    socket.on('connect', scheduleRefresh);
    return () => {
      clearTimeout(timer);
      socket.off('data:change', onChange);
      socket.off('connect', scheduleRefresh);
    };
  }, [loadTasks, loadDashboard, tab, isMgr]);

  useEffect(() => {
    if (tab !== 'dashboard' || !isMgr) return;
    return onValue(ref(db, 'mpw/dailyReports'), () => loadDashboard(), { signal: true });
  }, [loadDashboard, tab, isMgr]);

  /*
   * Call the work off.
   *
   * The reason is compulsory — the server rejects a cancel without one —
   * and that is deliberate rather than bureaucratic: a task that simply
   * vanishes off somebody's list is what teaches staff the list cannot be
   * trusted. One line is enough, and it stays on the task.
   */
  const cancelTask = async (tk) => {
    const reason = window.prompt(`Cancel "${tk.title}"?\n\nSay why, so the person it was assigned to can see what happened:`);
    if (reason === null) return;            // they backed out
    if (!reason.trim()) {
      showToast('Please say why it is being cancelled', 'error');
      return;
    }
    try {
      await dailyTasksApi.updateStatus(tk.id, { status: 'cancelled', reason: reason.trim() });
      showToast('Task cancelled', 'success');
      loadTasks();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to cancel task', 'error');
    }
  };

  const applyStatus = (task) => {
    if (!task?.id || !task.status) return;
    taskRequest.current += 1; // discard an older in-flight list response
    const closedCopies = new Set(task.alsoClosed || []);
    const sharedCopies = new Set(task.alsoUpdated || []);
    const patch = row => {
      if (row.id === task.id) return { ...row, ...task };
      if (closedCopies.has(row.id)) return { ...row, status: 'cancelled', cancelledAsDuplicateOf: task.id };
      if (sharedCopies.has(row.id)) return { ...row, status: task.status, completedAt: task.completedAt || null, reason: task.reason || null };
      return row;
    };
    setTasks(rows => rows.map(patch));
    setPreviousPending(rows => rows.map(patch));
    setRoutineRows(rows => rows.map(patch));
  };

  const quickStart = async (tk) => {
    try {
      const saved = await dailyTasksApi.updateStatus(tk.id, { status: 'in_progress' });
      applyStatus({ ...tk, ...saved, status: 'in_progress' });
      showToast('Task started', 'success');
      loadTasks();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to start task', 'error');
    }
  };

  const carryForwardAll = async (taskIds = []) => {
    try {
      const r = await dailyTasksApi.carryForward({ taskIds, targetDate: todayStr() });
      showToast(`Carried forward ${r?.carriedCount || 0} task(s) to today`, 'success');
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to carry forward', 'error');
    }
  };

  const deleteTask = async (tk) => {
    const reason = window.prompt(`Delete daily task "${tk.title}"? Enter the reason:`);
    if (reason === null) return;
    if (!reason.trim()) return showToast('Deletion reason is required', 'error');
    try {
      await dailyTasksApi.remove(tk.id, reason.trim());
      showToast('Daily task deleted', 'success');
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to delete task', 'error');
    }
  };

  const toggleSubtask = async (tk, subId) => {
    const nextSubtasks = (tk.subtasks || []).map((st) => (
      st.id === subId ? { ...st, done: !st.done } : st
    ));
    try {
      await dailyTasksApi.updateStatus(tk.id, { subtasks: nextSubtasks });
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to update checklist', 'error');
    }
  };

  const myTasksForToday = useMemo(() => {
    const uid = user?.uid;
    if (!isMgr || tab === 'my') {
      return isMgr ? tasks : tasks.filter((t) => t.assignedTo === uid);
    }
    return tasks;
  }, [tasks, isMgr, tab, user?.uid]);
  const teamIds = useMemo(() => new Set(teamMembers.map((member) => member.id)), [teamMembers]);
  const visibleTasks = useMemo(() => isTeamView
    ? tasks.filter((task) => teamIds.has(task.assignedTo))
    : myTasksForToday, [isTeamView, tasks, teamIds, myTasksForToday]);

  /*
   * Everything the day holds, each piece of work once: the day's own tasks,
   * and work still sitting on an old date that nobody has moved yet. The
   * oldest carried work comes first, because it has been late the longest.
   */
  const dayTasks = useMemo(() => {
    const seen = new Set();
    const rows = visibleTasks
      .concat(previousPending.filter((x) => (!isTeamView || teamIds.has(x.assignedTo))))
      .filter((x) => isRealTask(x) && !seen.has(x.id) && seen.add(x.id));
    const age = (x) => (isCarried(x, date) ? String(x.originalDate || x.date || '') : '9999');
    return rows.sort((a, b) => age(a).localeCompare(age(b)));
  }, [visibleTasks, previousPending, isTeamView, teamIds, date]);
  const buckets = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, dayTasks.filter((x) => inView(x, v, date))])), [dayTasks, date]);

  const bucketTasks = buckets[bucket] || [];
  // Finished work passed to me shows only under Completed, as my own does.
  const passedShown = passedRows.filter((x) => (x.status === 'completed') === (bucket === 'completed'));
  const taskLabel = useT(TASK_LABELS);
  const translation = useTaskTranslation(tab === 'dashboard' ? tasks : bucketTasks, isTaskList || tab === 'dashboard');

  /*
   * The carried pile holds two different things, and only one of them can
   * be carried forward.
   *
   * Most of it has already been moved to today and is merely marked with
   * where it came from. Pressing carry-forward on those would ask the
   * server to move today's work to today. Only the rows still sitting on
   * an older date have anywhere to go.
   */
  const stranded = bucketTasks.filter((x) => x.date && x.date < date);

  /*
   * How much of each list is done, counted over the whole day.
   *
   * The tabs cut a list in two: four of its tasks are still to do and
   * the other thirty-three are done. Counting only what the open tab
   * holds would head that list "0 of 4 done", which is false about the
   * list and reads as lost work. The heading is about the list, so it
   * is counted over the list.
   */
  const listProgress = useMemo(() => {
    const by = {};
    dayTasks.forEach((x) => {
      const k = x.listId || '_ungrouped';
      if (!by[k]) by[k] = { done: 0, total: 0 };
      by[k].total += 1;
      if (x.status === 'completed') by[k].done += 1;
    });
    return by;
  }, [dayTasks]);

  // Exactly what the list asks for, so the calendar counts the same work.
  const calendarParams = isTeamView
    ? { scope: 'team', ...(teamFilter ? { assignedTo: teamFilter } : {}) }
    : { ...(isMgr && empFilter ? { assignedTo: empFilter } : {}), ...(isMgr && deptFilter ? { department: deptFilter } : {}) };
  const scorePeople = isMgr
    ? staffList.filter((u) => u.uid !== user?.uid).map((u) => ({ id: u.uid, name: u.name || u.email || u.uid }))
    : teamMembers;

  const now = shopNow();

  /*
   * Let one person past the reporting gate for today.
   *
   * The reason is asked for here and required by the server: an
   * override with no reason is indistinguishable from the gate not
   * working, and months later nobody can tell which it was.
   */
  const togglePick = (id) => setPickedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.concat([id])));

  /*
   * Delete everything ticked.
   *
   * The confirmation says the COUNT and names the people whose work it
   * is, because "delete 23 tasks?" is impossible to sanity-check and
   * this is the one action that can empty somebody's whole day.
   */
  const deletePicked = async () => {
    if (!pickedIds.length) return;
    const picked = myTasksForToday.filter((t) => pickedIds.includes(t.id));
    const people = [...new Set(picked.map((t) => t.assignedToName || t.assignedTo).filter(Boolean))];
    const ok = window.confirm(
      `Delete ${pickedIds.length} task(s)?\n\n` +
      `They belong to: ${people.join(', ') || 'nobody'}.\n\n` +
      'This cannot be undone. It is recorded against your name.',
    );
    if (!ok) return;
    const reason = window.prompt('Why are these tasks being deleted?');
    if (reason === null) return;
    if (!reason.trim()) return showToast('Deletion reason is required', 'error');
    try {
      const r = await dailyTasksApi.bulkDelete(pickedIds, reason.trim());
      showToast(`Deleted ${r.deleted}`, 'success');
      setPickedIds([]);
      loadTasks();
    } catch (e) {
      showToast(describeError(e, 'Could not delete'), 'error');
    }
  };

  const grantOverride = async (emp) => {
    const note = window.prompt(
      `Why is ${emp.name} being allowed to carry on without their report?\n\n` +
      'This clears today only. The report is still owed, and this is recorded against your name.',
    );
    if (note === null) return;
    if (!note.trim()) {
      showToast('A reason is needed', 'error');
      return;
    }
    try {
      await dailyTasksApi.gateOverride(emp.userId, note.trim());
      showToast(`${emp.name} can carry on today`, 'success');
      loadDashboard();
    } catch (e) {
      showToast(describeError(e, 'Could not grant the override'), 'error');
    }
  };

  return (
    <div className="dt">
      {/* Shown here because this is the screen the gate never holds —
          the person it is about can always reach this page. */}
      <ReportingGateBanner onGoToReport={() => setShowReportModal(true)} />

      {/* Only once something is ticked: an always-present delete bar is
          a standing invitation to an accident. */}
      {isMgr && !isTeamView && pickedIds.length > 0 && (
        <div className="card" data-testid="bulk-bar"
          style={{ padding: '9px 13px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong data-testid="bulk-count" style={{ fontSize: 13.5 }}>{pickedIds.length} selected</strong>
          <button type="button" className="btn btn-xs btn-ghost" data-testid="bulk-select-all"
            onClick={() => setPickedIds(myTasksForToday.map((t) => t.id))}>
            Select All ({myTasksForToday.length})
          </button>
          <button type="button" className="btn btn-xs btn-ghost" data-testid="bulk-clear"
            onClick={() => setPickedIds([])}>{t('clear')}</button>
          <button type="button" className="btn btn-xs" data-testid="bulk-delete"
            style={{ background: 'var(--red)', color: '#fff', border: 'none', marginLeft: 'auto' }}
            onClick={deletePicked}><IconLabel label={t('deleteSel')} /></button>
        </div>
      )}
      <div className="dt-head flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="crm-page-title">{plainIconLabel(t('title'))}</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            {taskLabel('subtitle')}
          </div>
        </div>
        {!isTeamView && <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm dt-report-btn" onClick={() => setShowReportModal(true)}><IconLabel label={plainIconLabel(t('submitReport'))} /></button>
          {/* Not gated on isMgr: the whole point is that work which never
              came from a manager can still reach the day's list. */}
          <button className="btn btn-sm btn-primary" data-testid="add-my-task" onClick={() => setAddingMine(true)}>+ {t('addOwnPlain')}</button>
        </div>}
      </div>

      {/* Tabs */}
      <div className="dt-tabs">
        <TabBtn active={tab === 'my'} onClick={() => setTab('my')}><IconLabel label={t('title')} /></TabBtn>
        {isAdmin && <TabBtn active={tab === 'todo'} onClick={() => setTab('todo')}>{extra('todoTab')}</TabBtn>}
        <TabBtn active={tab === 'score'} onClick={() => setTab('score')}><IconLabel label={`🏆 ${taskLabel('scoreboard')}`} /></TabBtn>
        <TabBtn active={tab === 'report-cards'} onClick={() => setTab('report-cards')}>Daily report cards</TabBtn>
        {teamMembers.length > 0 && <TabBtn active={isTeamView} onClick={() => setTab('team')}>{taskLabel('teamTasks')}</TabBtn>}
        {isMgr && <TabBtn active={tab === 'assign'} onClick={() => setTab('assign')}><IconLabel label={t('assignBulk')} /></TabBtn>}
        <TabBtn active={tab === 'reports'} onClick={() => setTab('reports')}><IconLabel label={t('weeklyReport')} /></TabBtn>
        {isMgr && <TabBtn active={tab === 'dashboard'} onClick={() => setTab('dashboard')}><IconLabel label={plainIconLabel(t('mgmtDash'))} /></TabBtn>}
      </div>

      {/* Filters bar for My Tasks & Dashboard */}
      {tab !== 'assign' && tab !== 'score' && tab !== 'todo' && tab !== 'report-cards' && (
        <div className="card dt-filters">
          <input type="date" className="input" style={{ width: 'auto' }} value={date} onChange={(e) => setDate(e.target.value)} />
          {isTeamView && (
            <select aria-label={taskLabel('teamMember')} className="input" style={{ width: 'auto' }}
              value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
              <option value="">{taskLabel('allTeamMembers')}</option>
              {teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          )}
          {isMgr && !isTeamView && (
            <>
              <select className="input" style={{ width: 'auto' }} value={deptFilter} onChange={(e) => {
                const nextDept = e.target.value;
                setDeptFilter(nextDept);
                if (empFilter && nextDept) {
                  const emp = staffList.find((u) => u.uid === empFilter);
                  if (!emp || emp.department !== nextDept) setEmpFilter('');
                }
              }}>
                <option value="">{t('allDepts')}</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select className="input" style={{ width: 'auto' }} value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
                <option value="">{t('allEmps')}</option>
                {filteredStaff.map((u) => <option key={u.uid} value={u.uid}>{u.name || u.email}</option>)}
              </select>
              {/* A manager sees the whole company, with their own work somewhere in it. */}
              {myId && (
                <button type="button" data-testid="only-mine" aria-pressed={empFilter === myId}
                  className={`btn btn-sm ${empFilter === myId ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => { setDeptFilter(''); setEmpFilter(empFilter === myId ? '' : myId); }}>
                  {extra('onlyMine')}
                </button>
              )}
            </>
          )}
          {(isTaskList || tab === 'dashboard') && (
            <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm btn-ghost" onClick={translation.toggle}>
                {taskLabel(translation.enabled ? 'original' : 'translate')}
              </button>
              {translation.loading && <small role="status">{taskLabel('translating')}</small>}
              {translation.error && <small role="status" title={translation.error}>{taskLabel('translateError')}{' '}
                <button type="button" className="btn btn-xs btn-ghost" onClick={translation.retry}>{taskLabel('retry')}</button>
              </small>}
            </div>
          )}
          {tab === 'dashboard' && (
            <div className="flex" style={{ gap: 4, marginLeft: 'auto', flexWrap: 'wrap', alignItems: 'center' }}>
              {['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'].map((p) => (
                <button key={p} className={`btn btn-xs ${period === p ? 'btn-primary' : 'btn-ghost'}`}
                  data-testid={`period-${p}`}
                  onClick={() => setPeriod(p)} style={{ textTransform: 'capitalize' }}>
                  {p}
                </button>
              ))}
              {/* Both ends only when they are actually in use, so the row
                  does not carry two dead date boxes the rest of the time. */}
              {period === 'custom' && (
                <span className="flex items-center" style={{ gap: 4, marginLeft: 4 }}>
                  <input type="date" className="input" data-testid="period-from"
                    value={customFrom} onChange={(e) => setCustomFrom(e.target.value)}
                    style={{ padding: '2px 6px', fontSize: 12 }} />
                  <span style={{ fontSize: 12, color: 'var(--text3)' }}>→</span>
                  <input type="date" className="input" data-testid="period-to"
                    value={customTo} onChange={(e) => setCustomTo(e.target.value)}
                    style={{ padding: '2px 6px', fontSize: 12 }} />
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: DAILY TASKS LIST */}
      {isTaskList && <LedgerTotals ledger={dailyLedger} compact />}
      {isTaskList && <div className="card dt-tools">
      {routineRows.length > 0 && <details title="Excluded from task counts"><summary>SOP / KRA / KPI responsibilities ({routineRows.length})</summary>{routineRows.map(task => <p key={task.id}>{task.title} · {task.status} {date === todayStr() && !isTeamView && (task.assignedTo === myId || isMgr) && <button className="btn btn-ghost btn-sm" onClick={() => setUpdatingTask(task)}>Update responsibility progress</button>} {isMgr && <button className="btn btn-ghost btn-sm" onClick={() => setEditingTask(task)}>Edit responsibility type</button>}</p>)}</details>}
      <DailySopChecklist staff={isMgr ? staffList : []} />
      <DailyKpiChecklist />
      {isMgr && <TaskDuplicateReview date={date} assignedTo={empFilter} onResolved={() => { loadTasks(); loadDashboard(); }} />}
      {isMgr && <DeletedTaskHistory refresh={tasks} />}
      </div>}
      {isTaskList && passedShown.length > 0 && (
        <section className="card" data-testid="passed-to-me">
          <h3>Passed on to {isMgr && empFilter && empFilter !== myId ? 'this employee' : 'you'} ({passedShown.length})</h3>
          <p style={{ fontSize: 12.5, color: 'var(--text2)' }}>This work is counted for the person who passed it on, so it is not in the task totals.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {passedShown.map(task => (
              <TaskRow key={task.id} task={task} readOnly={!!dailyLedger && date < todayStr()} displayText={translation.display} now={now} isMgr={false} me={myId}
                onStart={() => quickStart(task)} onUpdate={() => setUpdatingTask(task)} onToggleSubtask={(subId) => toggleSubtask(task, subId)} />
            ))}
          </div>
        </section>
      )}
      {isTaskList && (
        <div className="task-day" style={calendarCollapsed && chartHidden ? { gridTemplateColumns: 'minmax(0,1fr)' } : undefined}>
          <div style={calendarCollapsed && chartHidden ? { gridColumn: '1 / -1' } : undefined}>
          <div className="dt-side-toggles">
          <button type="button" className="btn btn-outline btn-sm" aria-expanded={!calendarCollapsed} onClick={() => setCalendarCollapsed(v => !v)}>{calendarCollapsed ? 'Show calendar' : 'Minimise calendar'}</button>
          <button type="button" className="btn btn-outline btn-sm" aria-expanded={!chartHidden} onClick={() => setChartHidden(v => !v)}>{chartHidden ? 'Show chart' : 'Hide chart'}</button>
          </div>
          {!calendarCollapsed && <>
          <TaskCalendar
            date={date} today={todayStr()} view={bucket} viewLabel={taskLabel(`v_${bucket}`)}
            params={calendarParams} ready={calendarOn} refresh={taskChanges} onPick={setDate}
          />
          </>}
          {!chartHidden && <TaskChart ledger={dailyLedger} />}
          </div>
          <div className="card dt-list">
          {/* The counts are the point: how much is stuck or carried over is
              readable on the way in, without opening anything. */}
          <div className="flex items-center" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 14 }} data-testid="bucket-tabs">
            {VIEWS.map((b) => {
              const on = bucket === b;
              const n = buckets[b].length;
              return (
                <button
                  key={b}
                  type="button"
                  data-testid={`bucket-${b}`}
                  aria-pressed={on}
                  onClick={() => setBucket(b)}
                  className={`dt-pill${on ? ' is-on' : ''}`}
                >
                  <span>{taskLabel(`v_${b}`)}</span>
                  {/* Shown even at zero: "nothing is stuck" is information,
                      and a count that vanishes makes you wonder instead. */}
                  <span
                    data-testid={`count-${b}`}
                  >{loadFailed ? '–' : n}</span>
                </button>
              );
            })}
          </div>

          {bucket === 'carried' && stranded.length > 0 && isMgr && !isTeamView && (
            <div className="card" style={{ marginBottom: 14, padding: '10px 12px', borderLeft: '4px solid var(--amber, #f59e0b)' }}>
              <div className="flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>{t('carriedOver')}</div>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  data-testid="carry-all"
                  onClick={() => carryForwardAll(stranded.map((p) => p.id))}
                ><IconLabel label={t('carryAllToday')} /></button>
              </div>
            </div>
          )}

          {bucket === 'carried' && bucketTasks.length > 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10 }} data-testid="carried-help">
              {t('bCarriedHelp')}
            </div>
          )}

          {bucket === 'balance' && bucketTasks.length > 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10 }}>{taskLabel('h_balance')}</div>
          )}

          {/* Said once, above the list, rather than on every row: 'pending'
              is a word people read as 'not started', and here it is not. */}
          {bucket === 'pending' && bucketTasks.length > 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 10 }} data-testid="pending-help">
              {t('bPendingHelp')}
            </div>
          )}

          {loading ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>{t('loadingTasks')}</div>
          ) : loadFailed ? (
            <div className="card" role="alert" style={{ padding: 24, textAlign: 'center' }} data-testid="tasks-failed">
              <p style={{ margin: '0 0 12px' }}>{t('loadFailed')}</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => loadTasks(true)}>{t('retry')}</button>
            </div>
          ) : !bucketTasks.length ? (
            <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }} data-testid="bucket-empty">
              {taskLabel(bucket === 'all' && buckets.completed.length ? 'e_allDone' : `e_${bucket}`)}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {groupTasksByList(bucketTasks).length > 1 && (
                <div className="flex items-center" style={{ gap: 8, justifyContent: 'flex-end', marginBottom: -6 }}>
                  <button type="button" className="btn btn-ghost btn-xs" data-testid="lists-expand-all"
                    onClick={() => setOpenOverride(Object.fromEntries(
                      groupTasksByList(bucketTasks).map((g) => [g.listId || '_ungrouped', true]),
                    ))}>{t('showAll')}</button>
                  <button type="button" className="btn btn-ghost btn-xs" data-testid="lists-collapse-all"
                    onClick={() => setOpenOverride(Object.fromEntries(
                      groupTasksByList(bucketTasks).map((g) => [g.listId || '_ungrouped', false]),
                    ))}>{t('hideAll')}</button>
                </div>
              )}
              {groupTasksByList(bucketTasks).map((grp) => {
                const key = grp.listId || '_ungrouped';
                const tally = listProgress[key] || { done: 0, total: grp.tasks.length };
                const open = key in openOverride
                  ? openOverride[key]
                  : listsStartOpen({
                    total: bucketTasks.length,
                    filtered: bucket !== 'all' || !!empFilter || !!deptFilter,
                  });
                return (
                  <div key={key} data-testid="task-list-group">
                    {/* The heading the batch went out under, and the
                        control for the list under it. A day's work arrives
                        as a named list; reading it without the name loses
                        what the morning was about, and reading every task
                        of every list at once loses the morning. */}
                    <button
                      type="button"
                      data-testid="task-list-toggle"
                      aria-expanded={open}
                      onClick={() => setOpenOverride((m) => ({ ...m, [key]: !open }))}
                      className="dt-group flex items-center justify-between"
                    >
                      <span className="flex items-center" style={{ gap: 8, minWidth: 0 }}>
                        <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--text3)', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s', display: 'inline-block' }}>▶</span>
                        <span data-testid="task-list-title" style={{ fontSize: 14.5, fontWeight: 700 }}>
                          {translation.display(grp.listTitle) || t('addedByMe')}
                        </span>
                      </span>
                      <span className="flex items-center" style={{ gap: 10 }}>
                        {/* Shown whether the list is open or shut: closed
                            must still answer "how much is left here?". */}
                        <span data-testid="task-list-progress" style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 600 }}>
                          {taskLabel('doneOf').replace('{done}', tally.done).replace('{total}', tally.total)}
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>{taskLabel(open ? 'hide' : 'show')}</span>
                      </span>
                    </button>

                    {/* A manager remembers something at eleven o'clock.
                        Adding it to THIS list keeps the morning reading as
                        one list; a second assignment would show up as a
                        separate heading for the same day's work. */}
                    {isMgr && !isTeamView && grp.listId && open ? (
                      <div style={{ marginBottom: 8 }}>
                        <button className="dt-link" data-testid="task-list-add"
                          onClick={() => setAddingToList({ listId: grp.listId, listTitle: grp.listTitle })}>
                          + Add a task to this list
                        </button>
                      </div>
                    ) : null}

                    <div data-testid="task-list-body" hidden={!open} style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 10, marginBottom: 4 }}>
                      {/* A shut list draws nothing: most lists are shut, and
                          their tasks were half the page. */}
                      {open && grp.tasks.map((tk) => (
                        <TaskRow
                          key={tk.id}
                          task={tk}
                          readOnly={!!dailyLedger && date < todayStr()}
                          displayText={translation.display}
                          now={now}
                          isMgr={isMgr && !isTeamView}
                          me={myId}
                          onStart={isTeamView ? undefined : () => quickStart(tk)}
                          onDelegate={isTeamView ? undefined : () => setDelegatingTask(tk)}
                          onUpdate={isTeamView ? undefined : () => setUpdatingTask(tk)}
                          onFeedback={() => setFeedbackTask(tk)}
                          onCancel={() => cancelTask(tk)}
                          onEdit={() => setEditingTask(tk)}
                          onReview={isMgr || (isTeamView && teamIds.has(tk.assignedTo)) ? () => setReviewingTask(tk) : undefined}
                          onDelete={() => deleteTask(tk)}
                          onToggleSubtask={isTeamView ? undefined : (subId) => toggleSubtask(tk, subId)}
                          picked={pickedIds.includes(tk.id)}
                          onPick={togglePick}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Finished work, from before the day on screen. Only under Completed:
              it answers "what have I got through?", which is not a question
              anybody is asking while looking at what is still to do. */}
          {bucket === 'completed' && (
            <div style={{ marginTop: 16 }} data-testid="earlier-done">
              {earlier === null ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  data-testid="earlier-done-load"
                  disabled={earlierLoading}
                  onClick={loadEarlierDone}
                >{earlierLoading ? t('loadingTasks') : t('earlierDone')}</button>
              ) : !earlier.length ? (
                <div style={{ fontSize: 12.5, color: 'var(--text3)' }} data-testid="earlier-done-empty">
                  {t('noEarlierDone')}
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 8 }}>
                    {t('earlierDoneHelp')}
                  </div>
                  <div className="card" style={{ padding: 0 }} data-testid="earlier-done-list">
                    {earlier.map((x) => (
                      <div
                        key={x.id}
                        data-testid="earlier-done-row"
                        className="flex items-center justify-between"
                        style={{ gap: 10, padding: '9px 12px', borderBottom: '1px solid var(--border)' }}
                      >
                        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {x.title}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--text3)', whiteSpace: 'nowrap' }}>{x.date}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          </div>
        </div>
      )}

      {tab === 'score' && <TaskScoreboard today={todayStr()} people={scorePeople} />}
      {tab === 'report-cards' && <DailyReportCards initialDate={date} people={scorePeople} ownId={myId} management={isMgr} department={deptFilter} />}

      {tab === 'todo' && isAdmin && <MyTodoList today={todayStr()} />}

      {/* TAB 2: BULK ASSIGN */}
      {tab === 'assign' && isMgr && (
        <BulkAssignTab
          staffList={staffList}
          departments={departments}
          onAssigned={() => { setTab('my'); loadTasks(); }}
        />
      )}

      {/* TAB: WEEKLY / MONTHLY REPORT — everyone files their own, so
          unlike Assign and Dashboard this is not manager-only. */}
      {tab === 'reports' && (
        <PeriodReportsTab isMgr={isMgr} people={staffList} tenantName={profile && profile.tenantName} />
      )}

      {/* TAB 3: MANAGEMENT DASHBOARD */}
      {tab === 'dashboard' && isMgr && (
        <ManagementDashboardTab
          displayText={translation.display}
          reportDate={date}
          filters={{ ...(deptFilter && { department: deptFilter }), ...(empFilter && { assignedTo: empFilter }) }}
          onOverride={grantOverride}
          data={dashData}
          loading={dashLoading}
          tasks={tasks}
          previousPending={previousPending.filter(task => !isClosed(task))}
          onCarryForwardAll={() => carryForwardAll(previousPending.filter(task => !isClosed(task)).map((p) => p.id))}
          onFeedback={(tk) => setFeedbackTask(tk)}
        />
      )}

      {addingMine && (
        <AddMyTaskModal
          date={date}
          onClose={() => setAddingMine(false)}
          onAdded={() => { setAddingMine(false); loadTasks(); loadDashboard(); }}
        />
      )}

      {updatingTask && (
        <UpdateProgressModal
          task={updatingTask}
          onClose={() => setUpdatingTask(null)}
          onSaved={(saved) => { applyStatus(saved); setUpdatingTask(null); loadTasks(); }}
        />
      )}

      {addingToList && (
        <AddToListModal
          list={addingToList}
          date={date}
          staffList={staffList}
          onClose={() => setAddingToList(null)}
          onAdded={() => { setAddingToList(null); loadTasks(); }}
        />
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          staffList={staffList}
          onClose={() => setEditingTask(null)}
          onSaved={() => { setEditingTask(null); loadTasks(); }}
        />
      )}

      {delegatingTask && (
        <DelegateModal
          task={delegatingTask}
          onClose={() => setDelegatingTask(null)}
          onDone={() => { setDelegatingTask(null); loadTasks(); }}
        />
      )}

      {reviewingTask && (
        <ReviewModal
          task={reviewingTask}
          onClose={() => setReviewingTask(null)}
          onSaved={() => { setReviewingTask(null); loadTasks(); }}
        />
      )}

      {feedbackTask && (
        <FeedbackModal
          task={feedbackTask}
          onClose={() => setFeedbackTask(null)}
          onSaved={() => { setFeedbackTask(null); loadTasks(); loadDashboard(); }}
        />
      )}

      {showReportModal && (
        <SubmitDailyReportModal
          date={date}
          tasks={myTasksForToday.filter((t) => t.assignedTo === user?.uid || !isMgr)}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => { setShowReportModal(false); if (isMgr) loadDashboard(); }}
        />
      )}
    </div>
  );
}

function TabBtn({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className={`dt-pill${active ? ' is-on' : ''}`}>
      {children}
    </button>
  );
}

/**
 * Passing a task down the line.
 *
 * Offered to whoever the task was GIVEN to — not only to managers. The
 * real staff list has people with role `staff` who have juniors
 * reporting to them; a senior on the floor is not a manager by title but
 * the work genuinely passes through them.
 *
 * The wording is "pass to", never "reassign", because the task does not
 * move: the person it was given to stays answerable for it. That is
 * stated on the modal so nobody uses this expecting it to clear their
 * own list.
 */
function DelegateModal({ task, onClose, onDone }) {
  const t = useT(S);
  const [juniors, setJuniors] = useState(null);
  const [pick, setPick] = useState(task.delegatedTo || '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    dailyTasksApi.juniors()
      .then((r) => { if (alive) setJuniors(Array.isArray(r.juniors) ? r.juniors : []); })
      .catch(() => { if (alive) setJuniors([]); });
    return () => { alive = false; };
  }, []);

  const save = async (to) => {
    setBusy(true);
    try {
      await dailyTasksApi.delegate(task.id, { to, note: note.trim() || undefined });
      showToast(to ? 'Passed on' : 'Taken back', 'success');
      onDone();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not pass it on', 'error');
    } finally { setBusy(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '48px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 440 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><IconLabel label={t('passOn')} /></h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{task.title}</div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 12 }}>
          It stays on {task.assignedToName || 'their'} list — passing it on shares the work, it does not hand over the responsibility.
        </div>

        {task.delegatedTo ? (
          <div data-testid="delegate-current"
            style={{ padding: '8px 10px', background: 'var(--surface2)', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>
            Currently with <b>{task.delegatedToName}</b>
            <button type="button" className="btn btn-xs btn-ghost" data-testid="delegate-take-back"
              disabled={busy} onClick={() => save(null)}
              style={{ marginLeft: 8, border: '1px solid var(--border)' }}>
              Take it back
            </button>
          </div>
        ) : null}

        {juniors === null ? (
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>{t('loading')}</div>
        ) : juniors.length === 0 ? (
          /* Not an error. Most people have nobody under them, and saying
             so plainly beats an empty dropdown. */
          <div data-testid="delegate-none" style={{ fontSize: 12, color: 'var(--text2)' }}>
            Nobody reports to you, so there is no one to pass this to. Ask a manager to set the reporting line under Staff.
          </div>
        ) : (
          <>
            <div className="form-group">
              <label>{t('passTo')}</label>
              <select className="input" data-testid="delegate-pick" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">{t('chooseSomeone')}</option>
                {juniors.map((j) => (
                  <option key={j.id} value={j.id}>{j.name}{j.department ? ` · ${j.department}` : ''}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>{t('passNote')}</label>
              <input className="input" data-testid="delegate-note" value={note}
                onChange={(e) => setNote(e.target.value)} placeholder="e.g. material is in the godown" />
            </div>
            <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>{t('close')}</button>
              <button type="button" className="btn btn-primary" data-testid="delegate-save"
                disabled={busy || !pick} onClick={() => save(pick)}>
                {busy ? 'Passing…' : 'Pass it on'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function TaskRow({ task: tk, readOnly = false, displayText, now, isMgr, me, onStart, onUpdate, onFeedback, onCarryForward, onCancel, onEdit, onReview, onDelegate, onDelete, onToggleSubtask, picked, onPick }) {
  if (readOnly) { isMgr = false; onStart = onUpdate = onDelegate = onFeedback = onCarryForward = onCancel = onEdit = onReview = onDelete = onToggleSubtask = onPick = undefined; }
  const t = useT(S);
  const label = useT(TASK_LABELS);
  const st = STATUS_META[tk.status] || STATUS_META.todo;
  const carried = Number(tk.carryCount) || 0;
  const today = now.slice(0, 10);
  const rollingDays = daysRolling(tk, today);
  const od = isOverdue(tk, today, now.slice(11, 16));
  const subtasks = Array.isArray(tk.subtasks) ? tk.subtasks : [];
  const doneSubCount = subtasks.filter((s) => s.done).length;
  return (
    <div className="card dt-task">
      <div>
        <div style={{ minWidth: 0 }}>
          <div className="flex items-center" style={{ gap: 6, flexWrap: 'wrap' }}>
            {/* Managers only: selecting work to delete is not something
                the person doing it should be offered. */}
            {isMgr && onPick && (
              <input type="checkbox" data-testid="task-pick"
                checked={!!picked}
                onChange={() => onPick(tk.id)}
                aria-label={`Select ${displayText(tk.title)}`}
                style={{ marginRight: 2, cursor: 'pointer' }} />
            )}
            <strong className="dt-task-title">{displayText(tk.title)}</strong>
            <span className={`badge ${st.badge}`}>{label(STATUS_META[tk.status] ? tk.status : 'todo')}</span>
            {subtasks.length > 0 && (
              <span className={`badge ${doneSubCount === subtasks.length ? 'badge-green' : 'badge-blue'}`}>
                ☑ {doneSubCount}/{subtasks.length} Done
              </span>
            )}
            {/* Work the person did that nobody asked for still counts, and
                the day's record is wrong without it. */}
            {tk.selfAdded && <span className="badge" style={{ background: 'var(--surface2)' }} data-testid="task-self"><IconLabel label={t('addedByMe')} /></span>}
            {tk.workType === 'technical_support' && <span className="badge badge-blue">Technical support</span>}
            {tk.workType === 'unplanned_work' && <span className="badge badge-blue">Unplanned work</span>}
{/* A task on its fifth morning is a different conversation from
                one on its first, so the list says which — in days, which is
                what somebody asking "how long has this been going?" means.
                The redder it gets, the longer it has been sitting. */}
            {(carried > 0 || rollingDays > 0) && (
              <span
                className={`badge ${rollingDays >= 7 ? 'badge-red' : 'badge-amber'}`}
                data-testid="task-carried"
                title={tk.originalDate ? `First asked for on ${tk.originalDate}` : undefined}
              >
                ↪ {rollingDays > 0
                  ? (rollingDays === 1 ? label('oneDay') : label('manyDays').replace('{n}', rollingDays))
                  : t('carriedWord')}
              </span>
            )}
            {tk.priority === 'urgent' && <span className="badge badge-red"><IconLabel label={t('urgent')} /></span>}
            {od && <span className="badge badge-red">{t('overdueTag')}</span>}
            {tk.department && <span className="badge" style={{ background: 'var(--surface2)' }}>{tk.department}</span>}
            {tk.carriedFromDate && <span className="badge" style={{ background: 'var(--surface2)' }}>↪ {label('from')} {tk.carriedFromDate}</span>}
          </div>
          {tk.description && <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 4 }}>{displayText(tk.description)}</div>}
          {(tk.project || tk.requestingDepartment) && (
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>
              {[tk.brandName && `Brand: ${tk.brandName}`, tk.project && `Project: ${tk.project}`, tk.requestingDepartment && `Requested by: ${tk.requestingDepartment}`].filter(Boolean).join(' · ')}
            </div>
          )}
          {subtasks.length > 0 && (
            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--surface2, #f8fafc)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text2)' }}>
                Checklist ({doneSubCount}/{subtasks.length} completed · {subtasks.length - doneSubCount} remaining)
              </div>
              {subtasks.map((stItem) => (
                <label key={stItem.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={!!stItem.done}
                    disabled={!onToggleSubtask}
                    onChange={() => onToggleSubtask?.(stItem.id)}
                  />
                  <span style={{ textDecoration: stItem.done ? 'line-through' : 'none', color: stItem.done ? 'var(--text3)' : 'var(--text)' }}>
                    {displayText(stItem.title)}
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="dt-meta">
            <span>{tk.assignedToName}</span>
            <span>{tk.date} · {label('due')} {tk.deadlineTime || DEFAULT_EOD}</span>
            {tk.assignedAt && <span>{label('assignedAt')} {fmtTime(tk.assignedAt)}</span>}
            {tk.startedAt && <span>{label('startedAt')} {fmtTime(tk.startedAt)}</span>}
            {tk.completedAt && <span>{label('doneAt')} {fmtTime(tk.completedAt)}</span>}
            {tk.actualMinutes != null && <span>⏱ {tk.actualMinutes} {label('minutes')}</span>}
          </div>

          {tk.reason && tk.status !== 'completed' && (
            <div data-testid="task-reason-note"
              style={{ marginTop: 6, fontSize: 12, color: 'var(--amber, #b45309)', background: 'var(--amber-light)', padding: '5px 8px', borderRadius: 6 }}>
              <b>{label(carried > 0 && !NEEDS_REASON.includes(tk.status) ? 'heldUp' : 'reason')}:</b> {displayText(tk.reason)}
              {tk.expectedDate ? ` · ${label('expected')}: ${tk.expectedDate}` : ''}
            </div>
          )}

          {tk.remarks && (
            <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text)' }}>
              <b>{t('remarksLbl')}</b> {displayText(tk.remarks)}
            </div>
          )}

          {Array.isArray(tk.attachments) && tk.attachments.length > 0 && (
            <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {tk.attachments.map((a, idx) => (
                <a key={idx} href={a.url} target="_blank" rel="noopener noreferrer"
                  className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}>
                  📎 {a.name || `Attachment ${idx + 1}`}
                </a>
              ))}
            </div>
          )}

          {(tk.qualityRating || tk.managementFeedback) && (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--blue, #2563EB)', background: 'var(--blue-light)', padding: '5px 8px', borderRadius: 6 }}>
              {tk.qualityRating ? <span>⭐ {tk.qualityRating}/5 </span> : null}
              {tk.managementFeedback ? <span>· <b>{t('feedbackLbl')}</b> {displayText(tk.managementFeedback)}</span> : null}
            </div>
          )}
        </div>

        <div className="dt-actions">
          {/* What the review decided, and whether the task has been moved
            about since it was assigned — both readable without opening
            anything. */}
        {tk.reviewState === 'approved' && (
          <span className="badge badge-green" data-testid="task-approved"><IconLabel label={t('approved')} /></span>
        )}
        {Number(tk.reopenCount) > 0 && (
          <span className="badge badge-red" data-testid="task-reopened" title={tk.reviewNote || ''}>
            {'↩ Sent back ×' + tk.reopenCount}
          </span>
        )}
        {/* Where the work went. Without this a manager sees a task
            sitting on one person’s list with no sign that somebody
            else is actually doing it. */}
        {tk.delegatedTo && (
          <span className="badge badge-blue" data-testid="task-delegated"
            title={tk.delegatedByName ? `Passed on by ${tk.delegatedByName}` : undefined}>
            {'↳ ' + (tk.delegatedToName || 'passed on')}
          </span>
        )}
        {Array.isArray(tk.history) && tk.history.length > 0 && (
          <span className="badge" data-testid="task-edited" title="Changed since it was assigned">
            {'✎ ' + tk.history.length}
          </span>
        )}
        {tk.workProofRequired && tk.status !== 'cancelled' && (
            <span className="badge badge-amber" data-testid="task-proof-required" title="A photo or document is needed before this can be marked done">
              📎 {label('proofNeeded')}
            </span>
          )}
          {onStart && tk.status === 'todo' && (
            <button className="btn btn-xs btn-ghost" onClick={onStart} style={{ border: '1px solid var(--border)' }}>
             <Icon name="Play" /> {label('start')}
            </button>
          )}
          {onUpdate && <button className="btn btn-xs btn-primary" onClick={onUpdate}>{t('updateProg')}</button>}
          {/* Verifying comes FIRST for finished work, because that is the
              manager's actual next action on a completed task — the star
              rating is a nicety, signing it off is the decision. */}
          {onReview && tk.status === 'completed' && (
            <button className="btn btn-xs btn-primary" data-testid="task-review" onClick={onReview}>
              {tk.reviewState === 'approved' ? '✓ Approved' : '✓ Verify'}
            </button>
          )}
          {onDelegate && (isMgr || tk.assignedTo === me) && tk.status !== 'completed' && tk.status !== 'cancelled' && (
            <button className="btn btn-xs btn-ghost" data-testid="task-delegate" onClick={onDelegate}
              style={{ border: '1px solid var(--border)' }}>
              ↳ {label(tk.delegatedTo ? 'passedOn' : 'passOn')}
            </button>
          )}
          {isMgr && onEdit && (
            <button className="btn btn-xs btn-ghost" data-testid="task-edit" onClick={onEdit}
              style={{ border: '1px solid var(--border)' }}>
              ✎ Edit
            </button>
          )}
          {isMgr && (
            <button className="btn btn-xs btn-ghost" onClick={onFeedback} style={{ border: '1px solid var(--border)' }}>
             <Icon name="Star" />  Feedback
            </button>
          )}
          {/* Calling work off is the manager's decision, so it only shows
              for them, and only while there is still work to call off. */}
          {isMgr && onCancel && tk.status !== 'completed' && tk.status !== 'cancelled' && (
            <button className="btn btn-xs btn-ghost" data-testid="task-cancel" onClick={onCancel}
              style={{ border: '1px solid var(--border)', color: 'var(--text2)' }}>
              ✕ Cancel task
            </button>
          )}
          {isMgr && onCarryForward && tk.status !== 'completed' && (
            <button className="btn btn-xs btn-ghost" onClick={onCarryForward} style={{ border: '1px solid var(--border)' }}>
             <Icon name="CornerUpRight" />  Carry Forward
            </button>
          )}
          {isMgr && onDelete && (
            <button className="btn btn-xs btn-ghost" onClick={onDelete}
              style={{ border: '1px solid var(--border)', color: 'var(--red)' }}>
             <Icon name="Trash2" />  Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function BulkAssignTab({ staffList, departments, onAssigned }) {
  const t = useT(S);
  const extra = useT(TASK_EXTRA_TEXT);
  const [projectId, setProjectId] = useState('');
  const [projects, setProjects] = useState([]);
  // What the whole batch is called. A day's work is handed over as a named
  // list, not as ten unrelated lines, and the employee's screen is a great
  // deal easier to read for having the heading on it.
  const [listTitle, setListTitle] = useState('');
  const [workProofRequired, setWorkProofRequired] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState([{ title: '', description: '', priority: 'normal', deadlineTime: DEFAULT_EOD, subtasks: [], showSubtasks: false }]);
  // Always today, whatever day the list beside this was showing, until the
  // manager picks another. Left empty so a tab open overnight moves on too.
  const [pickedDate, setPickedDate] = useState('');
  const date = pickedDate || todayStr();
  const onLeave = useLeaveOn(date);
  const [defaultDeadlineTime, setDefaultDeadlineTime] = useState(DEFAULT_EOD);
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedUids, setSelectedUids] = useState([]);
  const [saving, setSaving] = useState(false);
  const projectDepartment = projects.find((item) => item.id === projectId)?.department;
  const eligibleStaff = projectDepartment ? staffList.filter((user) => user.department === projectDepartment) : staffList;
  const [coverage, setCoverage] = useState({}), [coverageError, setCoverageError] = useState(''), [coverageRevision, setCoverageRevision] = useState(0);
  useEffect(() => {
    let live = true; setCoverage({}); setCoverageError('');
    const refresh = () => Promise.resolve(dailyTasksApi.assignmentCoverage?.(date)).then(result => { if (live) setCoverage(result?.counts || {}); }).catch(() => { if (live) setCoverageError('Assignment status could not be loaded. Refresh before assigning.'); });
    refresh();
    const changed = message => { if (String(message?.path || '').includes('dailyTasks')) refresh(); };
    socket.on('data:change', changed); socket.on('connect', refresh);
    return () => { live = false; socket.off('data:change', changed); socket.off('connect', refresh); };
  }, [date, coverageRevision]);

  useEffect(() => {
    let active = true;
    dailyTasksApi.projectRegister().then(({ entries }) => {
      if (!active) return;
      const brands = new Map(entries.filter((item) => item.type === 'brand' && !item.archived).map((item) => [item.id, item.name]));
      setProjects(entries.filter((item) => item.type === 'project' && !item.archived && brands.has(item.brandId))
        .map((item) => ({ ...item, brandName: brands.get(item.brandId) })));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const applyPaste = () => {
    const parsed = parseTaskLines(pasteText);
    if (!parsed.length) return showToast('Paste at least one task line', 'error');
    setRows(parsed.map((title) => ({ title, description: '', priority: 'normal', deadlineTime: defaultDeadlineTime, subtasks: [], showSubtasks: false })));
    showToast(`Parsed ${parsed.length} task(s)`, 'success');
  };

  const toggleUid = (uid) => {
    setSelectedUids((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const selectByDept = (dept) => {
    setSelectedDept(dept);
    if (!dept) return;
    const ids = staffList.filter((u) => u.department === dept).map((u) => u.uid);
    setSelectedUids(ids);
  };

  const validRows = rows.filter((r) => r.title.trim());
  const needsPhoto = (r) => r.proof ?? workProofRequired;
  const nameOf = (uid) => { const u = staffList.find((x) => x.uid === uid); return u?.name || u?.email || uid; };

  const submit = async (e) => {
    e.preventDefault();
    if (!validRows.length) return showToast('Add at least one task title', 'error');
    if (!selectedUids.length && !selectedDept) return showToast('Select at least one employee or department', 'error');
    const away = selectedUids.filter((uid) => onLeave[uid]?.state === 'leave').map(nameOf);
    if (away.length && !window.confirm(put(extra('assignAnyway'), { names: away.join(', ') }))) return undefined;
    setSaving(true);
    try {
      const res = await dailyTasksApi.bulkAssign({
        tasks: validRows.map((r) => ({
          title: r.title,
          description: r.description,
          responsibilityType: r.responsibilityType || 'actionable',
          priority: r.priority,
          deadlineTime: r.deadlineTime,
          subtasks: (r.subtasks || []).map((s) => s.trim()).filter(Boolean),
          workProofRequired: needsPhoto(r),
        })),
        listTitle: listTitle.trim() || undefined,
        workProofRequired,
        ...(projectId && { projectId }),
        assignees: selectedUids,
        department: selectedDept || undefined,
        date,
        defaultDeadlineTime,
      });
      showToast(`Assigned ${res?.createdCount || validRows.length} daily task(s) & notified staff`, 'success');
      setCoverageRevision(value => value + 1);
      onAssigned();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to assign tasks', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Step 1 — what day, and what the list is called. Both before a
          single task is typed, because they frame everything under them. */}
      <div className="card">
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px' }}>1. Task list details</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label>{t('dateReq')}</label>
            <input type="date" className="input" data-testid="assign-date" value={date} onChange={(e) => setPickedDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ margin: 0, flex: '1 1 320px' }}>
            <label>{t('listTitle')}</label>
            <input className="input" data-testid="assign-list-title" value={listTitle}
              onChange={(e) => setListTitle(e.target.value)}
              placeholder="Today's Tasks — IT &amp; Development" />
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 8 }}>
          Everyone you assign gets this one heading, with the tasks below it inside.
        </div>
        {projects.length > 0 && (
          <label className="form-group" style={{ marginTop: 12 }}>
            Project
            <select className="input" value={projectId} onChange={(event) => {
              const id = event.target.value;
              setProjectId(id);
              const department = projects.find((item) => item.id === id)?.department;
              if (department) {
                setSelectedDept('');
                setSelectedUids((previous) => previous.filter((uid) => staffList.some((user) => user.uid === uid && user.department === department)));
              }
            }}>
              <option value="">No project</option>
              {projects.map((project) => <option value={project.id} key={project.id}>{project.brandName} · {project.name} · {project.department}</option>)}
            </select>
          </label>
        )}
        {/* One switch for the whole list; each task below has its own too. */}
        <label className="flex" style={{ gap: 8, alignItems: 'center', marginTop: 10, cursor: 'pointer' }}>
          <input type="checkbox" data-testid="assign-work-proof"
            checked={workProofRequired}
            onChange={(e) => {
              setWorkProofRequired(e.target.checked);
              setRows((prev) => prev.map(({ proof, ...r }) => r));
            }} />
          <span style={{ fontSize: 13 }}>
            <b>{extra('photoAll')}</b>
          </span>
        </label>
      </div>

      {/* Step 2 — the tasks themselves, with the format spelled out. */}
      <div className="card">
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 6px' }}>2. Add tasks — one per line</h3>
        {/* The format, shown rather than described: somebody pasting from
            WhatsApp wants to see that their numbering is fine as it is. */}
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 8 }}>
          <b>Format:</b> one task per line. Numbers and bullets (<code>1.</code> <code>2)</code> <code>-</code> <code>•</code> <code>[ ]</code>)
          are cleaned off automatically, so paste straight from WhatsApp or a notepad. Blank lines are ignored.
        </div>
        <div data-testid="format-example" style={{ fontSize: 12, fontFamily: 'monospace', background: 'var(--bg)', border: '1px dashed var(--border2, var(--border))', borderRadius: 6, padding: '8px 10px', marginBottom: 10, color: 'var(--text2)', whiteSpace: 'pre-line' }}>
          {'1. Follow up with ABC client\n2. Prepare flex print layout\n3. Check stock for vinyl roll'}
        </div>
        <textarea
          className="input"
          rows={5}
          data-testid="assign-paste"
          placeholder="Paste or type your task list here — one per line…"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
        />
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={applyPaste}>
           <Icon name="Zap" />  Parse Lines into Task List
          </button>
        </div>
      </div>

      {/* Multi-row Task Builder */}
      <div className="card">
        <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>3. Tasks ({validRows.length})</h3>
          <div className="flex items-center" style={{ gap: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--text2)' }}>Default EOD:</label>
            <input type="time" className="input" style={{ width: 'auto' }} value={defaultDeadlineTime} onChange={(e) => setDefaultDeadlineTime(e.target.value)} />
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 8 }}>{extra('photoEach')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((r, idx) => {
            const subList = Array.isArray(r.subtasks) ? r.subtasks : [];
            const activeSubCount = subList.filter((s) => s.trim()).length;
            return (
              <div key={idx} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>
                <div className="assign-task-row">
                  <div><input
                    className="input"
                    placeholder={`Task ${idx + 1} title *`}
                    value={r.title}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))}
                  /><select aria-label={`Responsibility type for row ${idx + 1}`} className="input" style={{ fontSize: 11, marginTop: 4 }} value={r.responsibilityType || 'actionable'} onChange={e => setRows(prev => prev.map((x, i) => i === idx ? { ...x, responsibilityType: e.target.value } : x))}><option value="actionable">Specific actionable task</option><option value="routine">Routine SOP / KRA / KPI responsibility</option></select></div>
                  <input
                    className="input"
                    placeholder="Notes / details (optional)"
                    value={r.description}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  />
                  <select
                    className="input"
                    value={r.priority}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, priority: e.target.value } : x)))}
                  >
                    <option value="normal">{t('normal')}</option>
                    <option value="urgent">{plainIconLabel(t('urgent'))}</option>
                  </select>
                  <input
                    type="time"
                    className="input"
                    title="Optional specific completion time"
                    value={r.deadlineTime}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, deadlineTime: e.target.value } : x)))}
                  />
                  <label className="flex items-center" style={{ gap: 5, margin: 0, fontSize: 12, whiteSpace: 'nowrap', cursor: 'pointer' }}>
                    <input type="checkbox" data-testid="row-photo" checked={needsPhoto(r)}
                      onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, proof: e.target.checked } : x)))} />
                    {extra('photoReq')}
                  </label>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ border: '1px solid var(--border)', whiteSpace: 'nowrap' }}
                    onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                      ? { ...x, showSubtasks: !x.showSubtasks, subtasks: (x.subtasks && x.subtasks.length) ? x.subtasks : [''] }
                      : x)))}
                  >
                    ☑ Sub-tasks{activeSubCount ? ` (${activeSubCount})` : ''}
                  </button>
                  <button aria-label="Remove"
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ color: 'var(--red)' }}
                    onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                  >
                    <Icon name="X" size={14} />
                  </button>
                </div>

                {r.showSubtasks && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--border)', paddingLeft: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--text2)', fontWeight: 600 }}>
                      Checklist items inside this task (employee can tick completed items individually):
                    </div>
                    {subList.map((stText, sIdx) => (
                      <div key={sIdx} className="flex items-center" style={{ gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text3)', width: 18 }}>{sIdx + 1}.</span>
                        <input
                          className="input"
                          style={{ flex: 1 }}
                          placeholder={`Sub-task ${sIdx + 1}…`}
                          value={stText}
                          onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx
                            ? { ...x, subtasks: x.subtasks.map((s, j) => (j === sIdx ? e.target.value : s)) }
                            : x)))}
                        />
                        <button aria-label="Remove"
                          type="button"
                          className="btn btn-xs btn-ghost"
                          style={{ color: 'var(--red)' }}
                          onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                            ? { ...x, subtasks: x.subtasks.filter((_, j) => j !== sIdx) }
                            : x)))}
                        >
                          <Icon name="X" size={14} />
                        </button>
                      </div>
                    ))}
                    <div>
                      <button
                        type="button"
                        className="btn btn-xs btn-ghost"
                        style={{ border: '1px solid var(--border)' }}
                        onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                          ? { ...x, subtasks: [...(x.subtasks || []), ''] }
                          : x)))}
                      >
                        + Add Sub-task Item
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="btn btn-xs btn-ghost"
          style={{ marginTop: 10, border: '1px solid var(--border)' }}
          onClick={() => setRows((prev) => [...prev, { title: '', description: '', priority: 'normal', deadlineTime: defaultDeadlineTime, subtasks: [], showSubtasks: false }])}
        >
          + Add Another Task Row
        </button>
      </div>

      {/* Multi-Employee / Department Target */}
      <div className="card">
        <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>4. Assign to employees ({selectedUids.length} selected)</h3>
          <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select className="input" style={{ width: 'auto' }} value={selectedDept} onChange={(e) => selectByDept(e.target.value)}>
              <option value="">{t('selByDept')}</option>
              {departments.filter((department) => !projectDepartment || department === projectDepartment).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSelectedUids(eligibleStaff.map((u) => u.uid))}>{t('selectAll')}</button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => { setSelectedUids([]); setSelectedDept(''); }}>{t('clear')}</button>
          </div>
        </div>
        {eligibleStaff.some((u) => onLeave[u.uid]) && (
          <div data-testid="leave-strip" style={{ fontSize: 13, marginBottom: 10, padding: '8px 10px', borderRadius: 8, background: 'var(--surface2)' }}>
            <b>{extra('leaveStrip')}</b>
            {eligibleStaff.filter((u) => onLeave[u.uid]).map((u) => (
              <div key={u.uid}>{u.name || u.email}: <LeaveBadge at={onLeave[u.uid]} /></div>
            ))}
          </div>
        )}
        {selectedUids.length > 1 && <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 8 }}>{extra('shared')}</div>}
        <p style={{ fontSize: 12 }}>Green means new management-assigned tasks already exist for {date}. Carry-forward-only and self-added tasks do not turn the box green.</p>
        {coverageError && <p role="status">{coverageError}</p>}
        <div className="assignment-teams">{departments.filter(department => !projectDepartment || department === projectDepartment).map(department => { const team = eligibleStaff.filter(person => person.department === department), assigned = team.filter(person => Number(coverage[person.uid]) > 0).length; return <button type="button" key={department} aria-label={`Assign to ${department} team`} className={team.length && assigned === team.length ? 'assignment-done' : ''} onClick={() => selectByDept(department)}>{department}<span className="assignment-status">{assigned}/{team.length} staff assigned</span></button>; })}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
          {eligibleStaff.map((u) => {
            const checked = selectedUids.includes(u.uid);
            return (
              <label
                key={u.uid}
                className={`dt-person${Number(coverage[u.uid]) > 0 ? ' assignment-done' : ''}${onLeave[u.uid] ? ' is-away' : ''}`}
                data-testid={`assignment-person-${u.uid}`}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
                  borderRadius: 8, border: checked ? '1px solid var(--primary, #2563EB)' : '1px solid var(--border)',
                  background: checked ? 'var(--blue-light)' : undefined, cursor: 'pointer', fontSize: 13,
                }}
              >
                <input type="checkbox" checked={checked} onChange={() => toggleUid(u.uid)} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name || u.email}</div>
                  <div style={{ fontSize: 11, color: 'var(--text3)' }}>{u.department || u.role}</div>
                  {Number(coverage[u.uid]) > 0 && <span className="assignment-status">✓ Already assigned: {coverage[u.uid]} task(s)</span>}
                  <LeaveBadge at={onLeave[u.uid]} />
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="card dt-submit">
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          Total assignments to create: <b>{validRows.length * selectedUids.length}</b> (notifications sent automatically)
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Assigning…' : 'Assign Tasks & Notify'}
        </button>
      </div>
    </form>
  );
}

/**
 * Weekly and monthly reports.
 *
 * The draft arrives already written from the period's tasks — the same
 * trick that makes the daily report get filed at all. Nobody starts a
 * weekly summary from an empty box on a Saturday evening, so a weekly
 * report that demanded one simply would not exist.
 *
 * Everything is editable before filing, and what the employee types wins
 * over the draft: somebody who rewrote their week in their own words must
 * not have it replaced by generated text.
 */
function PeriodReportsTab({ isMgr, tenantName, people = [] }) {
  const t = useT(S);
  const extra = useT(TASK_EXTRA_TEXT);
  const [period, setPeriod] = useState('week');
  const [anchor, setAnchor] = useState(todayStr);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState([]);

  // Only set once the user actually types, so a re-fetched draft is not
  // blocked by an empty string the user never entered.
  const [edited, setEdited] = useState({});

  const loadDraft = useCallback(async () => {
    setLoading(true);
    try {
      const d = await dailyTasksApi.periodDraft({ period, date: anchor });
      setDraft(d);
      setEdited({});
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not load the draft', 'error');
    } finally {
      setLoading(false);
    }
  }, [period, anchor]);

  const loadFiled = useCallback(async () => {
    try {
      const r = await dailyTasksApi.periodReports({ period });
      setRows(r?.rows || []);
    } catch (e) { /* the list is secondary; the draft is the point */ }
  }, [period]);

  useEffect(() => { loadDraft(); loadFiled(); }, [loadDraft, loadFiled]);

  const val = (key) => edited[key] ?? draft?.submitted?.[key] ?? draft?.draft?.[key] ?? '';
  const set = (key) => (e) => setEdited((p) => ({ ...p, [key]: e.target.value }));

  /*
   * The form to draw. A server that has not been restarted yet sends
   * no template at all, so there is a fallback here rather than a
   * blank screen — the two fields it names are the ones that existed
   * before templates did.
   */
  const tpl = (draft && draft.template) || {
    key: 'general',
    name: '',
    fields: [
      { id: 'completedTasks', label: 'What was completed', long: true, auto: true },
      { id: 'blockers', label: 'Still outstanding', long: true, auto: true },
    ],
  };
  // Re-opening a filed report must show what was written in it, not an
  // empty form that silently wipes those answers on the next save.
  const filedFields = (draft && draft.submitted && draft.submitted.fields) || {};

  const file = async () => {
    setSaving(true);
    try {
      await dailyTasksApi.submitPeriod({
        period,
        date: anchor,
        completedTasks: val('completedTasks'),
        blockers: val('blockers'),
        planNext: val('planNext'),
        // Everything the department’s own form asked for. The server
        // keeps only the ids its template declares, so this cannot
        // write stray keys onto a filed report.
        fields: Object.fromEntries(
          (tpl.fields || [])
            .filter((f) => f.id !== 'completedTasks' && f.id !== 'blockers')
            .map((f) => [f.id, edited[f.id] !== undefined ? edited[f.id] : (filedFields[f.id] || '')])
            .filter(([, v]) => String(v).trim()),
        ),
      });
      showToast('Report filed', 'success');
      await loadDraft();
      await loadFiled();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not file the report', 'error');
    } finally {
      setSaving(false);
    }
  };

  const act = async (kind, r) => {
    if (kind === 'copy') {
      const ok = await copyReport(r, tenantName);
      showToast(ok ? 'Copied' : 'Could not copy', ok ? 'success' : 'error');
      return;
    }
    if (kind === 'share') {
      const how = await shareReport(r, tenantName);
      if (how === 'shared') showToast('Shared', 'success');
      else if (how === 'copied') showToast('Copied — paste it where you need it', 'success');
      return;
    }
    if (kind === 'download') { downloadReport(r, tenantName); return; }
    if (kind === 'print' && !printReport(r, tenantName)) {
      showToast('Allow pop-ups to print', 'error');
    }
  };

  const stats = (draft && draft.draft && draft.draft.taskStats) || {};

  return (
    <div>
      {isMgr && <EmployeeMonthReport people={people} />}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>{extra('reportingPeriod')}</h3>
        <div className="flex" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ margin: 0, flex: '0 0 150px' }}>
            <label>{t('period')}</label>
            <select className="input" data-testid="period-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="week">{t('thisWeek')}</option>
              <option value="month">{t('thisMonth')}</option>
            </select>
          </div>
          <div className="form-group" style={{ margin: 0, flex: '0 0 170px' }}>
            <label>Any date inside it</label>
            <input type="date" className="input" data-testid="period-anchor" value={anchor}
              onChange={(e) => setAnchor(e.target.value)} />
          </div>
          {draft ? (
            <div style={{ fontSize: 13, color: 'var(--text2)', paddingBottom: 6 }}>
              {/* Spelled out, because "this week" means different things to
                  different people and the report covers one exact window. */}
              Covering <b>{draft.from}</b> to <b>{draft.to}</b> · {draft.taskCount} task(s)
            </div>
          ) : null}
        </div>
      </div>

      {loading ? <div className="card">{t('loading')}</div> : null}

      {!loading && draft ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>
              {draft.submitted ? 'Already filed — edit and file again to replace it' : 'Draft, written from your tasks'}
            </strong>
            {Object.keys(stats).length ? (
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>
                {stats.completed}/{stats.total} done · {stats.completionPct}%
                {stats.cancelled ? ` · ${stats.cancelled} cancelled` : ''}
                {stats.daysWorked ? ` · ${stats.daysWorked} day(s) with tasks` : ''}
              </span>
            ) : null}
          </div>

          {/* The form the server chose for this department. */}
          {tpl.name && tpl.key !== 'general' ? (
            <div data-testid="period-template" style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 8 }}>
              {tpl.name} report form{draft.department ? ` · ${draft.department}` : ''}
            </div>
          ) : null}

          {tpl.fields.map((f) => {
            // The two fields every template shares keep their own ids,
            // because the draft fills them in and a filed report has
            // carried them since before templates existed.
            const shared = f.id === 'completedTasks' || f.id === 'blockers';
            const value = shared
              ? val(f.id)
              : (edited[f.id] !== undefined ? edited[f.id] : (filedFields[f.id] || ''));
            const onChange = shared
              ? set(f.id)
              : (e) => setEdited((p) => ({ ...p, [f.id]: e.target.value }));
            return (
              <div className="form-group" key={f.id}>
                <label>{f.label}</label>
                {f.long ? (
                  <textarea
                    className="input" rows={f.id === 'completedTasks' ? 6 : 3}
                    data-testid={`period-field-${f.id}`}
                    value={value} onChange={onChange} placeholder={f.hint || ''}
                  />
                ) : (
                  <input
                    className="input" data-testid={`period-field-${f.id}`}
                    value={value} onChange={onChange} placeholder={f.hint || ''}
                  />
                )}
                {f.auto ? (
                  <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 2 }}>
                    Filled in from your tasks — change it freely, what you write is what is filed.
                  </div>
                ) : null}
              </div>
            );
          })}

          <div className="form-group">
            <label>Plan for next {period === 'week' ? 'week' : 'month'}</label>
            <textarea className="input" rows={3} data-testid="period-plan"
              value={edited.planNext || ''} onChange={set('planNext')}
              placeholder="What you intend to get through…" />
          </div>

          {draft.draft && draft.draft.cancelled ? (
            <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10, borderLeft: '2px solid var(--border)', paddingLeft: 10 }}>
              {/* Listed, but not as a blocker: making somebody explain in
                  writing work that was taken off them is unfair. */}
              <b>{t('cancelledIn')}</b>
              <pre style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{draft.draft.cancelled}</pre>
            </div>
          ) : null}

          <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" data-testid="period-file" disabled={saving} onClick={file}>
              {saving ? 'Filing…' : (draft.submitted ? 'File again' : 'File this report')}
            </button>
            {draft.submitted ? (
              <>
                <button className="btn btn-ghost" data-testid="period-copy"
                  style={{ border: '1px solid var(--border)' }} onClick={() => act('copy', draft.submitted)}>{t('copy')}</button>
                <button className="btn btn-ghost" data-testid="period-share"
                  style={{ border: '1px solid var(--border)' }} onClick={() => act('share', draft.submitted)}>{t('share')}</button>
                <button className="btn btn-ghost" data-testid="period-print"
                  style={{ border: '1px solid var(--border)' }} onClick={() => act('print', draft.submitted)}>{t('print')}</button>
                <button className="btn btn-ghost" data-testid="period-download"
                  style={{ border: '1px solid var(--border)' }} onClick={() => act('download', draft.submitted)}>{t('download')}</button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="card">
        <strong style={{ fontSize: 14 }}>
          {isMgr ? 'Filed reports (whole shop)' : 'Your filed reports'} ({rows.length})
        </strong>
        {rows.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 8 }}>{t('nothingFiled')}</div>
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {rows.map((r) => (
            <div key={r._id || r.id} data-testid="filed-report"
              style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {r.userName} · {r.from} → {r.to}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                    {(r.taskStats || {}).completed}/{(r.taskStats || {}).total} done
                    {(r.taskStats || {}).completionPct != null ? ` · ${r.taskStats.completionPct}%` : ''}
                  </div>
                </div>
                <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}
                    onClick={() => act('copy', r)}>{t('copy')}</button>
                  <button className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}
                    onClick={() => act('share', r)}>{t('share')}</button>
                  <button className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}
                    onClick={() => act('print', r)}>{t('print')}</button>
                  <button className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}
                    onClick={() => act('download', r)}>{t('download')}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function reportCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function reportMetrics(row) {
  return {
    ...row,
    total: reportCount(row.total),
    completed: reportCount(row.completed),
    inProgress: reportCount(row.inProgress),
    // Older dashboards used onHold for the current notCompleted bucket.
    pendingHold: reportCount(row.pending) + reportCount(row.onHold) + reportCount(row.notCompleted),
    overdue: reportCount(row.overdue),
    completionPct: row.completionPct == null ? null : reportCount(row.completionPct),
  };
}

/** Today's work and old work are finished at different rates, so never one figure. */
function CompletionSplit({ row }) {
  return <span style={{ whiteSpace: 'nowrap' }}>New <b>{pct(row.newTaskCompletionPercentage)}</b> · Backlog <b>{pct(row.backlogClearancePercentage)}</b></span>;
}

function ManagementDashboardTab({ data, reportDate, filters, loading, tasks, previousPending, onCarryForwardAll, onFeedback, onOverride, displayText }) {
  const t = useT(S);
  const label = useT(TASK_LABELS);
  const s = reportMetrics(data?.summary || {});
  const employees = (data?.employees || []).map(reportMetrics);
  const departments = (data?.departments || []).map(reportMetrics);

  /*
   * The exported grids, built from the same arrays the tables render.
   *
   * Percentages and times go out as plain numbers rather than "82%" and
   * "45 min": a spreadsheet cannot total a column of strings, and totalling
   * it is the first thing anyone does with a downloaded report. The unit
   * moves into the column heading instead.
   */
  const empGrid = data?.ledger ? { headers: ['Employee', 'Department', ...ledgerFacts({}).slice(0, -1).map(([label]) => label)], rows: data.ledger.cards.map(card => [card.name, card.department, ...ledgerFacts(card).slice(0, -1).map(([, value]) => value ?? 0)]) } : {
    headers: ['Employee', 'Department', 'Assigned', 'Completed', 'Pending/Hold', 'Overdue',
      'Completion %', 'Time Spent (min)', 'Quality', 'Daily Report'],
    rows: employees.map((e) => [
      e.name || '', e.department || '', e.total, e.completed,
      e.pendingHold, e.overdue,
      e.completionPct, e.totalMinutes ?? 0, e.avgRating ?? '',
      e.reportSubmitted ? 'Submitted' : 'Pending',
    ]),
  };
  const deptGrid = data?.ledger ? { headers: ['Department', ...ledgerFacts({}).slice(0, -1).map(([label]) => label)], rows: (data.departments || []).map(card => [card.department, ...ledgerFacts(card).slice(0, -1).map(([, value]) => value ?? 0)]) } : {
    headers: ['Department', 'Assigned', 'Completed', 'Pending/Hold', 'Overdue', 'Completion %'],
    rows: departments.map((d) => [
      d.department || d.name || '', d.total, d.completed,
      d.pendingHold, d.overdue, d.completionPct,
    ]),
  };
  // The filters that produced these figures belong in the filename, or
  // three downloads in a morning are indistinguishable in the folder.
  const span = `${s.from || ''}-to-${s.to || ''}`;
  const thStyle = {
    padding: '10px 14px',
    textAlign: 'left',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text2)',
    borderBottom: '1px solid var(--border)',
    background: 'var(--surface2, #f8fafc)',
    whiteSpace: 'nowrap',
  };
  const tdStyle = {
    padding: '10px 14px',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {loading && <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>{t('refreshing')}</div>}

      <LedgerTotals ledger={data?.ledger} />
      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        <KpiCard label="Total Assigned" value={s.total} />
        <KpiCard label="Completed" value={s.completed} color="var(--green, #059669)" />
        <KpiCard label="In Progress" value={s.inProgress} color="var(--blue, #2563EB)" />
        <KpiCard label="Pending / Hold" value={s.pendingHold} color="var(--amber, #d97706)" />
        <KpiCard label="Overdue" value={s.overdue} color="var(--red, #dc2626)" />
        {data?.ledger ? <>
          <KpiCard label="New task completion" value={pct(s.newTaskCompletionPercentage)} />
          <KpiCard label="Backlog clearance" value={pct(s.backlogClearancePercentage)} />
        </> : <KpiCard label="Completion %" value={s.completionPct == null ? 'Not available' : `${s.completionPct}%`} />}
      </div>

      <FullTaskReport from={s.from} to={s.to} filters={filters} />

      {/* Previous Pending Carry Forward */}
      {previousPending.length > 0 && (
        <div className="card flex items-center justify-between" style={{ gap: 10, flexWrap: 'wrap', borderLeft: '4px solid var(--amber, #f59e0b)' }}>
          <div>
            <b>Previous Pending Tasks: {previousPending.length}</b>
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>{t('carryFwdHelp')}</div>
          </div>
          <button className="btn btn-sm btn-primary" onClick={onCarryForwardAll}>
           <Icon name="CornerUpRight" />  Carry Forward ({previousPending.length})
          </button>
        </div>
      )}

      {/* Department-wise Breakdown (placed above Employee-wise Performance) */}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
          Department-wise breakdown
        </div>
        <table style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={thStyle}>{t('department')}</th>
              <th style={thStyle}>{t('assigned')}</th>
              <th style={thStyle}>{t('completed')}</th>
              <th style={thStyle}>{t('pendingHold')}</th>
              <th style={thStyle}>{t('overdue')}</th>
              <th style={thStyle}>{data?.ledger ? 'New / backlog completion' : t('completionPc')}</th>
            </tr>
          </thead>
          <tbody>
            {!departments.length ? (
              <tr><td colSpan={6} style={{ ...tdStyle, textAlign: 'center', color: 'var(--text3)', padding: 16 }}>{t('noTasksRange')}</td></tr>
            ) : departments.map((d) => (
              <tr key={d.department}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{d.department}</td>
                <td style={tdStyle}>{d.total}</td>
                <td style={{ ...tdStyle, color: 'var(--green)' }}>{d.completed}</td>
                <td style={tdStyle}>{d.pendingHold}</td>
                <td style={{ ...tdStyle, color: d.overdue > 0 ? 'var(--red)' : 'inherit' }}>{d.overdue}</td>
                <td style={tdStyle}>
                  {data?.ledger ? <CompletionSplit row={d} /> : (
                  <span className={`badge ${d.completionPct >= 80 ? 'badge-green' : d.completionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                    {d.completionPct == null ? 'Not available' : `${d.completionPct}%`}
                  </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--border)' }}>
          <ExportButtons
            title={`Department-wise performance (${s.period || 'daily'}: ${s.from} to ${s.to})`}
            grid={deptGrid}
            fileBase={`department-report-${span}`}
            size="xs" />
        </div>
      </div>

      {/* Employee Performance Comparison */}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
          Employee-wise performance &amp; daily report status ({s.period || 'daily'}: {s.from} → {s.to})
          <div style={{ fontSize: 12, fontWeight: 400, marginTop: 4 }}>
            Daily Report status requires a report submitted for {reportDate}. Completing a report reminder task alone does not submit a report.
          </div>
        </div>
        <table style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={thStyle}>{t('employee')}</th>
              <th style={thStyle}>{t('department')}</th>
              <th style={thStyle}>{t('assigned')}</th>
              <th style={thStyle}>{t('completed')}</th>
              <th style={thStyle}>{t('pendingHold2')}</th>
              <th style={thStyle}>{t('overdue')}</th>
              <th style={thStyle}>{data?.ledger ? 'New / backlog completion' : t('completion')}</th>
              <th style={thStyle}>{t('timeSpent')}</th>
              <th style={thStyle}>{t('quality')}</th>
              <th style={thStyle}>{t('dailyReport')}</th>
              <th style={thStyle}>{t('override')}</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.userId}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{e.name}</td>
                <td style={tdStyle}>{e.department}</td>
                <td style={tdStyle}>{e.total}</td>
                <td style={{ ...tdStyle, color: 'var(--green)' }}>{e.completed}</td>
                <td style={tdStyle}>{e.pendingHold}</td>
                <td style={{ ...tdStyle, color: e.overdue > 0 ? 'var(--red)' : 'inherit' }}>{e.overdue}</td>
                <td style={tdStyle}>
                  {data?.ledger ? <CompletionSplit row={e} /> : (
                  <span className={`badge ${e.completionPct >= 80 ? 'badge-green' : e.completionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                    {e.completionPct == null ? 'Not available' : `${e.completionPct}%`}
                  </span>
                  )}
                </td>
                <td style={tdStyle}>{e.totalMinutes ? `${e.totalMinutes} min` : '—'}</td>
                <td style={tdStyle}>{e.avgRating ? `⭐ ${e.avgRating}` : '—'}</td>
                <td style={tdStyle}>
                  <span className={`badge ${e.reportSubmitted ? 'badge-green' : 'badge-amber'}`}>
                    {e.reportSubmitted ? '✓ Submitted' : '⏳ Pending'}
                  </span>
                </td>
                {/*
                  * The emergency override, on the row for the person it
                  * concerns. It clears TODAY only and the report is still
                  * owed, so it is a way past the door rather than a way
                  * out of the work, and the reason goes against the name.
                  */}
                <td style={tdStyle}>
                  {!e.reportSubmitted && (
                    <button type="button" className="btn btn-xs btn-ghost"
                      data-testid="gate-override"
                      title={`Let ${e.name} carry on today despite a pending report`}
                      onClick={() => onOverride && onOverride(e)}
                      style={{ border: '1px solid var(--border)', fontSize: 11 }}>
                     <Icon name="LockKeyholeOpen" />  Allow today
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--border)' }}>
          <ExportButtons
            title={`Employee-wise performance (${s.period || 'daily'}: ${s.from} to ${s.to})`}
            grid={empGrid}
            fileBase={`employee-report-${span}`}
            size="xs" />
        </div>
      </div>

      {/* Task Review List */}
      {tasks.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
            Task details, work proof &amp; quality feedback
          </div>
          <table style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={thStyle}>{t('task')}</th>
                <th style={thStyle}>{t('employee')}</th>
                <th style={thStyle}>{t('status')}</th>
                <th style={thStyle}>{t('timings')}</th>
                <th style={thStyle}>{t('remarksProof')}</th>
                <th style={thStyle}>{t('feedback')}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((tk) => (
                <tr key={tk.id}>
                  <td style={tdStyle}>
                    <div style={{ fontWeight: 600 }}>{displayText(tk.title)}</div>
                    {Array.isArray(tk.subtasks) && tk.subtasks.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--blue, #2563EB)' }}>
                        ☑ {tk.subtasks.filter((s) => s.done).length}/{tk.subtasks.length} sub-tasks done
                      </div>
                    )}
                    {tk.reason && <div style={{ fontSize: 11, color: 'var(--amber)' }}>{label('reason')}: {displayText(tk.reason)} (ETA: {tk.expectedDate || '—'})</div>}
                  </td>
                  <td style={tdStyle}>{tk.assignedToName}</td>
                  <td style={tdStyle}><span className={`badge ${(STATUS_META[tk.status] || STATUS_META.pending).badge}`}>{label(STATUS_META[tk.status] ? tk.status : 'pending')}</span></td>
                  <td style={{ ...tdStyle, fontSize: 11.5 }}>
                    <div>Start: {fmtTime(tk.startedAt)}</div>
                    <div>Done: {fmtTime(tk.completedAt)}</div>
                    {tk.actualMinutes != null && <div>⏱ {tk.actualMinutes}m</div>}
                  </td>
                  <td style={{ ...tdStyle, fontSize: 12 }}>
                    {tk.remarks && <div>{displayText(tk.remarks)}</div>}
                    {Array.isArray(tk.attachments) && tk.attachments.map((a, i) => (
                      <div key={i}><a href={a.url} target="_blank" rel="noopener noreferrer">📎 {a.name}</a></div>
                    ))}
                  </td>
                  <td style={tdStyle}>
                    {tk.qualityRating && <div>⭐ {tk.qualityRating}/5</div>}
                    {tk.managementFeedback && <div style={{ fontSize: 11.5, color: 'var(--text2)' }}>{displayText(tk.managementFeedback)}</div>}
                    <button className="btn btn-xs btn-ghost" onClick={() => onFeedback(tk)} style={{ marginTop: 2, border: '1px solid var(--border)' }}>
                      Rate / Feedback
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, color }) {
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="crm-stat-label">{label}</div>
      <div className="crm-stat-value" style={{ color: color || 'var(--text)', marginTop: 4 }}>{value}</div>
    </div>
  );
}

/**
 * A task the employee sets themselves.
 *
 * Deliberately the smallest form on this page: a title, and a date that is
 * already filled in. Somebody logging the plotter repair they just finished
 * will not stop to pick a priority and a deadline, and a form that asks
 * them to is a form they close — leaving the day's record saying they did
 * nothing.
 */
function AddMyTaskModal({ date, onClose, onAdded }) {
  const t = useT(S);
  const control = useT(taskControls);
  const taskLabel = useT(TASK_LABELS);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workType, setWorkType] = useState('self_assigned');
  const [project, setProject] = useState('');
  const [requestingDepartment, setRequestingDepartment] = useState('');
  const [actualMinutes, setActualMinutes] = useState('');
  const [status, setStatus] = useState('todo');
  const [saving, setSaving] = useState(false);
  const loggedWork = workType !== 'self_assigned';

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return showToast('What did you do?', 'error');
    setSaving(true);
    try {
      await dailyTasksApi.addMine({
        date, title: title.trim(), description: description.trim() || undefined, workType,
        ...(loggedWork && { project: project.trim(), requestingDepartment: requestingDepartment.trim(), actualMinutes, status }),
      });
      showToast('Added to your day', 'success');
      onAdded();
    } catch (err) {
      showToast(describeError(err, 'Could not add the task'), 'error');
    } finally { setSaving(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(ev) => ev.stopPropagation()}
        style={{ width: '100%', maxWidth: 460, boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>{loggedWork ? control('logWork') : t('addOwnPlain')}</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 0 }}>
          {control('ownTaskHint').replace('{date}', date)}
        </p>
        <div className="form-group">
          <label htmlFor="own-task-type">{control('workType')}</label>
          <select id="own-task-type" className="input" value={workType} onChange={(ev) => setWorkType(ev.target.value)}>
            <option value="self_assigned">{control('regularWork')}</option>
            <option value="unplanned_work">{control('unplannedWork')}</option>
            <option value="technical_support">{control('supportWork')}</option>
          </select>
        </div>
        {loggedWork && <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
          <div className="form-group flex-1">
            <label htmlFor="own-task-project">{control('project')}</label>
            <input id="own-task-project" className="input" value={project} onChange={(ev) => setProject(ev.target.value)} maxLength={120} required />
          </div>
          <div className="form-group flex-1">
            <label htmlFor="own-task-department">{control('requestedBy')}</label>
            <input id="own-task-department" className="input" value={requestingDepartment} onChange={(ev) => setRequestingDepartment(ev.target.value)} maxLength={120} required />
          </div>
        </div>}
        <div className="form-group">
          <label htmlFor="own-task-title">{control(loggedWork ? 'workTitle' : 'whatDidYouDo')}</label>
          <input id="own-task-title" className="input" data-testid="my-task-title" value={title} autoFocus
            onChange={(ev) => setTitle(ev.target.value)} required />
        </div>
        <div className="form-group">
          <label htmlFor="own-task-description">{control(loggedWork ? 'workDescription' : 'optionalDetails')}</label>
          <textarea id="own-task-description" className="input" rows={2} value={description} onChange={(ev) => setDescription(ev.target.value)} required={loggedWork} />
        </div>
        {loggedWork && <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
          <div className="form-group flex-1">
            <label htmlFor="own-task-minutes">{control('minutesRequired')}</label>
            <input id="own-task-minutes" className="input" type="number" min="0" max="1440" step="1"
              value={actualMinutes} onChange={(ev) => setActualMinutes(ev.target.value)} required />
          </div>
          <div className="form-group flex-1">
            <label htmlFor="own-task-status">{control('completionStatus')}</label>
            <select id="own-task-status" className="input" value={status} onChange={(ev) => setStatus(ev.target.value)}>
              <option value="todo">{taskLabel('todo')}</option>
              <option value="in_progress">{taskLabel('in_progress')}</option>
              <option value="completed">{taskLabel('completed')}</option>
            </select>
          </div>
        </div>}
        <div className="flex justify-end" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{control('cancel')}</button>
          <button type="submit" className="btn btn-primary" data-testid="my-task-save" disabled={saving}>
            {control(saving ? 'adding' : 'addToDay')}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function UpdateProgressModal({ task, onClose, onSaved }) {
  const taskLabel = useT(TASK_LABELS);
  const control = useT(taskControls);
  const [status, setStatus] = useState(task.status || 'todo');
  const [reason, setReason] = useState(task.reason || '');
  const [dependencyReason, setDependencyReason] = useState(task.dependencyReason || '');
  const [expectedDate, setExpectedDate] = useState(task.expectedDate || '');
  const [remarks, setRemarks] = useState(task.remarks || '');
  const [actualMinutes, setActualMinutes] = useState(task.actualMinutes != null ? String(task.actualMinutes) : '');
  const [attachments, setAttachments] = useState(Array.isArray(task.attachments) ? task.attachments : []);
  const [subtasks, setSubtasks] = useState(Array.isArray(task.subtasks) ? task.subtasks.map((s) => ({ ...s })) : []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const needsReason = NEEDS_REASON.includes(status);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadApi.upload(file);
        if (res?.url) {
          setAttachments((prev) => [...prev, { url: res.url, name: file.name, type: file.type, size: file.size }]);
        }
      }
      showToast('File(s) uploaded', 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    // The reason is the whole point of these two answers: without it,
    // tomorrow's carried copy says only that nobody did the work, which the
    // list already showed. The expected date stays optional — a blocked job
    // often has no honest date, and a forced one is worse than none.
    if (needsReason && !dependencyReason) return showToast('Select a dependency reason.', 'error');
    if (needsReason && !reason.trim()) {
      return showToast(status === 'pending'
        ? 'Please say why this is pending.'
        : 'Please say why this was not completed.', 'error');
    }
    setSaving(true);
    try {
      const saved = await dailyTasksApi.updateStatus(task.id, {
        status,
        reason: reason.trim(),
        dependencyReason: needsReason ? dependencyReason : null,
        expectedDate: expectedDate || '',
        remarks: remarks.trim(),
        actualMinutes: actualMinutes !== '' ? Number(actualMinutes) : undefined,
        attachments,
        ...(subtasks.length > 0 ? { subtasks } : {}),
      });
      showToast('Task progress updated', 'success');
      onSaved({ ...task, ...saved, status });
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to update task', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 500, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>{control('progressTitle')}</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 13.5 }}>{task.title}</div>

        {subtasks.length > 0 && (
          <div className="form-group">
            <label>Select Completed Sub-tasks ({subtasks.filter((s) => s.done).length}/{subtasks.length})</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface2, #f8fafc)' }}>
              {subtasks.map((stItem) => (
                <label key={stItem.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={!!stItem.done}
                    onChange={() => setSubtasks((prev) => prev.map((x) => (x.id === stItem.id ? { ...x, done: !x.done } : x)))}
                  />
                  <span style={{ textDecoration: stItem.done ? 'line-through' : 'none', color: stItem.done ? 'var(--text3)' : 'var(--text)' }}>
                    {stItem.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="form-group">
          <label>{control('statusRequired')}</label>
          <select className="input" data-testid="task-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {/* An unanswered task offers its own state so the box is never
                blank, but it is not something anyone chooses. */}
            {status === 'todo' && <option value="todo">{taskLabel('todo')}</option>}
            {OUTCOMES.map((k) => <option key={k} value={k}>{taskLabel(k)}</option>)}
          </select>
        </div>

        {needsReason && (
          <>
            <div className="form-group">
              <label>{control(status === 'pending' ? 'pendingReason' : 'incompleteReason')}</label>
              <select aria-label="Dependency reason" className="input" required value={dependencyReason} onChange={e => setDependencyReason(e.target.value)}><option value="">Select dependency reason</option><option value="client">Client Dependency</option><option value="vendor">Vendor Dependency</option><option value="internal">Internal Dependency</option><option value="management_approval">Management Approval</option><option value="other">Other</option></select>
              <input className="input" data-testid="task-reason" value={reason} onChange={(e) => setReason(e.target.value)}
                required />
            </div>
            <div className="form-group">
              <label>{control('expectedBy')}</label>
              <input type="date" className="input" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </div>
          </>
        )}

        <div className="form-group">
          <label>{control('remarks')}</label>
          <textarea className="input" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={control('remarksPlaceholder')} />
        </div>

        <div className="form-group">
          <label>{control('minutesOptional')}</label>
          <input type="number" min="0" className="input" value={actualMinutes} onChange={(e) => setActualMinutes(e.target.value)} placeholder={control('minutesAuto')} />
        </div>

        {/* Asked for only on the tasks that need it. What an older task already
            carries still shows, so nothing on file disappears. */}
        {(task.workProofRequired || attachments.length > 0) && <div className="form-group">
          <label>{control('attachments')}</label>
          {task.workProofRequired && <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" onChange={handleFiles} disabled={uploading} />}
          {uploading && <div style={{ fontSize: 12, color: 'var(--blue)', marginTop: 4 }}>{control('uploading')}</div>}
          {attachments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {attachments.map((a, idx) => (
                <div key={idx} className="flex items-center justify-between" style={{ fontSize: 12, padding: '3px 6px', background: 'var(--surface2)', borderRadius: 4 }}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">📎 {a.name}</a>
                  <button aria-label="Remove" type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }}
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}><Icon name="X" size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>}

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{control('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>{control(saving ? 'saving' : 'saveUpdate')}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/**
 * Change a task that has already gone out, and show what has been changed
 * before.
 *
 * The history is in the same window as the fields on purpose. A manager
 * about to move a deadline for the third time should be able to see that
 * it has already moved twice — that is the information that changes the
 * decision, and putting it on a separate screen means nobody looks.
 */
/**
 * Add one more task to a list that is already on people's screens.
 *
 * Deliberately smaller than the bulk assign tab: at this point the date,
 * the heading and usually the people are already decided, so asking for
 * them again would be asking the manager to re-enter what they are
 * looking at. Passing the existing listId is what keeps the morning
 * reading as one list rather than two.
 */
function AddToListModal({ list, date, staffList, onClose, onAdded }) {
  const t = useT(S);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('normal');
  const [deadlineTime, setDeadlineTime] = useState(DEFAULT_EOD);
  const [picked, setPicked] = useState([]);
  const [proof, setProof] = useState(false);
  const extra = useT(TASK_EXTRA_TEXT);
  const onLeave = useLeaveOn(date);
  const [saving, setSaving] = useState(false);

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.concat([id])));

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { showToast('What is the task?', 'error'); return; }
    if (!picked.length) { showToast('Who is it for?', 'error'); return; }
    setSaving(true);
    try {
      await dailyTasksApi.bulkAssign({
        listId: list.listId,          // joins the existing list
        listTitle: list.listTitle || undefined,
        date,
        assignees: picked,
        workProofRequired: proof,
        tasks: [{
          title: title.trim(),
          description: description.trim(),
          priority,
          deadlineTime,
        }],
      });
      showToast('Added to the list', 'success');
      onAdded();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Could not add the task', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>＋ Add to this list</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 12 }}>
          {list.listTitle || 'This list'} · {date}
        </div>

        <div className="form-group">
          <label>Task *</label>
          <input className="input" data-testid="addto-title" value={title}
            onChange={(e) => setTitle(e.target.value)} placeholder="Cut 4x8 acrylic for the wedding board" />
        </div>
        <div className="form-group">
          <label>Instructions</label>
          <textarea className="input" rows={2} data-testid="addto-description" value={description}
            onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ flex: '1 1 140px' }}>
            <label>Priority</label>
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="normal">{t('normal')}</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div className="form-group" style={{ flex: '1 1 140px' }}>
            <label>By time</label>
            <input type="time" className="input" value={deadlineTime} onChange={(e) => setDeadlineTime(e.target.value)} />
          </div>
        </div>

        <div className="form-group">
          <label>Who gets it? *</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {staffList.map((u) => (
              <button type="button" key={u.id} data-testid="addto-staff"
                className={`btn btn-xs ${picked.includes(u.id) ? 'btn-primary' : 'btn-ghost'}`}
                style={picked.includes(u.id) ? undefined : { border: '1px solid var(--border)' }}
                onClick={() => toggle(u.id)}>
                {u.name || u.email || u.id}{onLeave[u.id]?.state === 'leave' ? ` · ${put(extra('leaveTill'), { date: niceDate(onLeave[u.id].to) })}` : ''}
              </button>
            ))}
          </div>
        </div>

        <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 12, cursor: 'pointer' }}>
          <input type="checkbox" data-testid="addto-work-proof" checked={proof} onChange={(e) => setProof(e.target.checked)} />
          <span style={{ fontSize: 13 }}>{extra('photoReq')}</span>
        </label>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" data-testid="addto-save" disabled={saving}>
            {saving ? 'Adding…' : 'Add task'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function EditTaskModal({ task, staffList, onClose, onSaved }) {
  const t = useT(S);
  const [title, setTitle] = useState(task.title || '');
  const [description, setDescription] = useState(task.description || '');
  const [priority, setPriority] = useState(task.priority === 'urgent' ? 'urgent' : 'normal');
  const [deadlineDate, setDeadlineDate] = useState(task.deadlineDate || '');
  const [deadlineTime, setDeadlineTime] = useState(task.deadlineTime || '');
  const [assignedTo, setAssignedTo] = useState(task.assignedTo || '');
  const [proof, setProof] = useState(!!task.workProofRequired);
  const [responsibilityType, setResponsibilityType] = useState(task.responsibilityType || 'actionable');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const onLeave = useLeaveOn(deadlineDate && deadlineDate > todayStr() ? deadlineDate : todayStr());
  const leaveWords = useLeaveWords();
  const extra = useT(TASK_EXTRA_TEXT);

  const history = Array.isArray(task.history) ? task.history.slice().reverse() : [];

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { showToast('A task needs a title', 'error'); return; }
    setSaving(true);
    try {
      // Everything is sent, and the server works out what actually moved —
      // so an unchanged form records nothing and the history stays
      // readable.
      const saved = await dailyTasksApi.edit(task.id, {
        responsibilityType,
        title: title.trim(),
        description: description.trim(),
        priority,
        deadlineDate: deadlineDate || '',
        deadlineTime: deadlineTime || '',
        assignedTo,
        workProofRequired: proof,
        note: note.trim(),
      });
      showToast('Task updated', 'success');
      onSaved(saved);
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to update task', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 520, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <label>Responsibility type<select className="input" value={responsibilityType} onChange={e => setResponsibilityType(e.target.value)}><option value="actionable">Specific actionable task</option><option value="routine">Regular SOP / KRA / KPI responsibility (excluded from task count)</option></select></label>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><IconLabel label="✎ Edit task" /></h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div className="form-group">
          <label>Task *</label>
          <input className="input" data-testid="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-group">
          <label>Instructions</label>
          <textarea className="input" rows={3} data-testid="edit-description" value={description}
            onChange={(e) => setDescription(e.target.value)} placeholder="What exactly is wanted…" />
        </div>

        <div className="flex" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ flex: '1 1 150px' }}>
            <label>Priority</label>
            <select className="input" data-testid="edit-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="normal">{t('normal')}</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div className="form-group" style={{ flex: '1 1 150px' }}>
            <label>Deadline date</label>
            <input type="date" className="input" data-testid="edit-deadline-date" value={deadlineDate}
              onChange={(e) => setDeadlineDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ flex: '1 1 120px' }}>
            <label>By time</label>
            <input type="time" className="input" data-testid="edit-deadline-time" value={deadlineTime}
              onChange={(e) => setDeadlineTime(e.target.value)} />
          </div>
        </div>

        <div className="form-group">
          <label>Assigned to</label>
          <select className="input" data-testid="edit-assignee" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            {!staffList.some((u) => u.id === assignedTo) && assignedTo ? (
              <option value={assignedTo}>{task.assignedToName || assignedTo}</option>
            ) : null}
            {staffList.map((u) => (
              <option key={u.id} value={u.id}>{u.name || u.email || u.id}{onLeave[u.id] ? ` (${leaveWords(onLeave[u.id])})` : ''}</option>
            ))}
          </select>
          {assignedTo !== task.assignedTo ? (
            <div style={{ fontSize: 12, color: 'var(--amber, #b45309)', marginTop: 4 }}>
              {/* Both people are told, so nobody keeps working on a task
                  that is no longer theirs. */}
              Moving this off {task.assignedToName || 'them'} — both will be notified.
            </div>
          ) : null}
        </div>

        <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 10, cursor: 'pointer' }}>
          <input type="checkbox" data-testid="edit-work-proof" checked={proof} onChange={(e) => setProof(e.target.checked)} />
          <span style={{ fontSize: 13 }}>{extra('photoReq')}</span>
        </label>

        <div className="form-group">
          <label>Why the change? (optional, kept with the history)</label>
          <input className="input" data-testid="edit-note" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Customer moved the delivery date" />
        </div>

        {history.length ? (
          <div style={{ marginTop: 4, marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              What has changed ({history.length})
            </div>
            <div data-testid="edit-history" style={{ maxHeight: 180, overflowY: 'auto', borderLeft: '2px solid var(--border)', paddingLeft: 10 }}>
              {history.map((h) => (
                <div key={h.id || `${h.at}-${h.field}`} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 6 }}>
                  <b>{h.label || h.field}</b>: {h.from} → {h.to}
                  <div style={{ color: 'var(--text3)' }}>
                    {h.byName} · {fmtTime(h.at)}{h.note ? ` · ${h.note}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" data-testid="edit-save" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/**
 * Sign finished work off, or send it back.
 *
 * Before this, "completed" meant only that the employee had said so —
 * there was a star rating and a comment box, but nothing recorded whether
 * the work was ACCEPTED, and no way to put a wrongly-finished job back on
 * somebody's list without a manager editing the status by hand.
 *
 * Sending back demands a note. A reviewer who can reject work without
 * saying why stops being trusted within about a week.
 */
function ReviewModal({ task, onClose, onSaved }) {
  const [decision, setDecision] = useState('approved');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const mustSayWhy = decision === 'reopened';

  const submit = async (e) => {
    e.preventDefault();
    if (mustSayWhy && !note.trim()) { showToast('Please say what needs redoing', 'error'); return; }
    setSaving(true);
    try {
      await dailyTasksApi.review(task.id, { decision, note: note.trim() });
      showToast(decision === 'approved' ? 'Approved' : 'Sent back', 'success');
      onSaved();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to save review', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 440 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><IconLabel label="✓ Verify work" /></h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
          {task.title} — {task.assignedToName}
        </div>
        {(task.remarks || task.attachments?.length > 0) && (
          <div className="card" style={{ marginBottom: 12, background: 'var(--surface2)' }}>
            {task.remarks && <p style={{ marginBottom: 6 }}>{task.remarks}</p>}
            {task.attachments?.map((file) => (
              <div key={file.url}>
                <a href={file.url} target="_blank" rel="noopener noreferrer">{file.name || 'Open work proof'}</a>
              </div>
            ))}
          </div>
        )}

        <div className="flex" style={{ gap: 8, marginBottom: 12 }}>
          <button type="button" data-testid="review-approve"
            className={`btn btn-sm ${decision === 'approved' ? 'btn-primary' : 'btn-ghost'}`}
            style={decision === 'approved' ? undefined : { border: '1px solid var(--border)' }}
            onClick={() => setDecision('approved')}>
            Approve
          </button>
          <button type="button" data-testid="review-reopen"
            className={`btn btn-sm ${decision === 'reopened' ? 'btn-primary' : 'btn-ghost'}`}
            style={decision === 'reopened' ? undefined : { border: '1px solid var(--border)' }}
            onClick={() => setDecision('reopened')}>
            Send back for redo
          </button>
        </div>

        <div className="form-group">
          <label>{mustSayWhy ? 'What needs redoing? *' : 'Note (optional)'}</label>
          <textarea className="input" rows={3} data-testid="review-note" value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={mustSayWhy ? 'The cut is 2mm short on the left edge' : 'Good work'} />
        </div>

        {mustSayWhy ? (
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
            {/* Not back to "not started": the work was begun, and telling
                somebody to start from nothing is both wrong and galling. */}
            This goes back on their list as In Progress.
          </div>
        ) : null}

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" data-testid="review-save" disabled={saving}>
            {saving ? 'Saving…' : (decision === 'approved' ? 'Approve' : 'Send back')}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function FeedbackModal({ task, onClose, onSaved }) {
  const [rating, setRating] = useState(task.qualityRating ? String(task.qualityRating) : '5');
  const [feedback, setFeedback] = useState(task.managementFeedback || '');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await dailyTasksApi.feedback(task.id, { qualityRating: Number(rating), managementFeedback: feedback.trim() });
      showToast('Feedback saved', 'success');
      onSaved();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to save feedback', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 440, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="Star" className="crm-icon-inline" /> Work Quality &amp; Feedback</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{task.title} — {task.assignedToName}</div>
        <div className="form-group">
          <label>Quality Rating (1–5)</label>
          <select className="input" value={rating} onChange={(e) => setRating(e.target.value)}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'⭐'.repeat(n)} ({n}/5)</option>)}
          </select>
        </div>
        <div className="form-group">
          <label>Management Feedback</label>
          <textarea className="input" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Review comments for employee…" />
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Feedback'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function SubmitDailyReportModal({ date, tasks, onClose, onSubmitted }) {
  const control = useT(taskControls);
  const completedDefault = tasks
    .filter((t) => t.status === 'completed')
    .map((t) => `✓ ${t.title}${t.remarks ? ` (${t.remarks})` : ''}`)
    .join('\n');
  const blockersDefault = tasks
    .filter((t) => t.status !== 'completed')
    .map((t) => `• ${t.title} [${t.status}]${t.reason ? ` — ${t.reason}` : ''}${t.expectedDate ? ` (ETA: ${t.expectedDate})` : ''}`)
    .join('\n');

  const [completedTasks, setCompletedTasks] = useState(completedDefault);
  const [blockers, setBlockers] = useState(blockersDefault);
  const [planTomorrow, setPlanTomorrow] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await dailyTasksApi.submitReport({ date, completedTasks, blockers, planTomorrow });
      showToast('Daily Work Report submitted', 'success');
      onSubmitted();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to submit daily report', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 520, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="FilePenLine" className="crm-icon-inline" /> {control('submitDailyTitle')} ({date})</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div className="form-group">
          <label>{control('completedToday')}</label>
          <textarea className="input" rows={4} value={completedTasks} onChange={(e) => setCompletedTasks(e.target.value)} required />
        </div>
        <div className="form-group">
          <label>{control('blockers')}</label>
          <textarea className="input" rows={3} value={blockers} onChange={(e) => setBlockers(e.target.value)} />
        </div>
        <div className="form-group">
          <label>{control('tomorrowPlan')}</label>
          <textarea className="input" rows={2} value={planTomorrow} onChange={(e) => setPlanTomorrow(e.target.value)} />
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{control('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{control(saving ? 'submitting' : 'submitReport')}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
