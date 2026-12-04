// Registered tasks and their options, so the geofence tests can see what was (re)started.
const reg = new Map();
export const __reg = reg;
export const defineTask = () => {};
export const isTaskRegisteredAsync = async (name) => reg.has(name);
export const getTaskOptionsAsync = async (name) => reg.get(name) || null;
export const isTaskDefined = () => false;
export const unregisterTaskAsync = async (name) => { reg.delete(name); };
