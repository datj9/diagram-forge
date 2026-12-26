import { layoutGantt } from '../layout/gantt.mjs';
import { checkOptionalText, isValidId } from '../validation.mjs';
import { findCycle, validateEntries } from './entries.mjs';
import { dayOf, isoOf, scheduleTasks } from './gantt-schedule.mjs';
import { ganttSchema } from './schemas.mjs';

const MAX_TASKS = 40;
const MAX_TASK_DAYS = 3650;
const MAX_SPAN_YEARS = 20;
const DATE_RULE = 'must be a real date written YYYY-MM-DD';

function checkDates(task, path, errors) {
  for (const key of ['start', 'end']) {
    if (task[key] != null && dayOf(task[key]) == null) errors.push(`${path}.${key} ${DATE_RULE}, got ${JSON.stringify(task[key])}.`);
  }
  if (task.start == null && task.after == null) errors.push(`${path} needs a start date, or an after task to follow.`);
}

function checkLength(task, path, errors) {
  if (task.milestone != null && typeof task.milestone !== 'boolean') errors.push(`${path}.milestone must be true or false.`);
  if (task.milestone === true) {
    if (task.end != null || task.days != null) errors.push(`${path} is a milestone, so it takes a start date but no end or days.`);
    return;
  }
  if (task.end != null && task.days != null) errors.push(`${path} has both end and days; give one of them.`);
  if (task.end == null && task.days == null) errors.push(`${path} needs an end date or a number of days.`);
  if (task.days != null && !(Number.isInteger(task.days) && task.days >= 1 && task.days <= MAX_TASK_DAYS)) errors.push(`${path}.days must be a whole number from 1 to ${MAX_TASK_DAYS}.`);
}

function checkTask(task, path, errors) {
  checkOptionalText(task, path, ['section'], errors);
  if (task.after != null && !isValidId(task.after)) errors.push(`${path}.after must be the id of another task.`);
  checkDates(task, path, errors);
  checkLength(task, path, errors);
  if (task.progress != null && !(typeof task.progress === 'number' && task.progress >= 0 && task.progress <= 100)) errors.push(`${path}.progress must be a number from 0 to 100.`);
}

function checkSchedule({ tasks, today }, errors) {
  const spans = scheduleTasks(tasks);
  spans.forEach(({ start, finish, afterIndex }, index) => {
    if (finish < start || (finish === start && !tasks[index].milestone)) errors.push(`tasks[${index}].end is before its start ${isoOf(start)}.`);
    if (afterIndex != null && start < spans[afterIndex].finish) errors.push(`tasks[${index}] starts before tasks[${afterIndex}] "${tasks[index].after}" ends on ${isoOf(spans[afterIndex].finish - 1)}.`);
  });
  const days = [...spans.flatMap(({ start, finish }) => [start, finish]), ...(today == null ? [] : [dayOf(today)])];
  if (Math.max(...days) - Math.min(...days) > MAX_SPAN_YEARS * 366) errors.push(`gantt supports a span of at most ${MAX_SPAN_YEARS} years.`);
}

function validateGantt(model, errors) {
  const errorsBefore = errors.length;
  const ids = validateEntries(model, 'tasks', { max: MAX_TASKS, isIdOptional: true, check: (task, path) => checkTask(task, path, errors) }, errors);
  if (model.today != null && dayOf(model.today) == null) errors.push(`today ${DATE_RULE}, got ${JSON.stringify(model.today)}.`);
  if (errors.length > errorsBefore) return;
  model.tasks.forEach(({ after }, index) => {
    if (after != null && !ids.has(after)) errors.push(`tasks[${index}].after references unknown id "${after}".`);
  });
  if (errors.length > errorsBefore) return;
  const afterById = new Map(model.tasks.map(({ id, after }) => [id, after]));
  const looping = findCycle(ids, id => (afterById.get(id) == null ? [] : [afterById.get(id)]));
  if (looping != null) return errors.push(`tasks form a cycle through after: "${looping}".`);
  checkSchedule(model, errors);
}

function describeGantt({ tasks, today }) {
  const taskTexts = scheduleTasks(tasks).map(({ start, finish, afterIndex }, index) => {
    const { label, section, progress, milestone } = tasks[index];
    const dates = milestone ? `milestone on ${isoOf(finish - 1)}` : `${isoOf(start)} to ${isoOf(finish - 1)}`;
    const facts = [section && `section ${section}`, dates, progress != null && `${progress}% done`, afterIndex != null && `after ${tasks[afterIndex].label}`].filter(Boolean);
    return `${label} (${facts.join(', ')})`;
  });
  return `gantt diagram. Tasks: ${taskTexts.join('; ')}.${today ? ` Today: ${today}.` : ''}`;
}

const layout = ({ tasks, today }, frame) => layoutGantt({
  tasks: scheduleTasks(tasks).map((span, index) => ({ ...span, label: tasks[index].label, section: tasks[index].section, progress: tasks[index].progress, isMilestone: tasks[index].milestone === true })),
  today: today == null ? null : dayOf(today)
}, frame);

export const ganttType = { id: 'gantt', family: 'gantt', schema: ganttSchema, validate: validateGantt, layout, describe: describeGantt };
