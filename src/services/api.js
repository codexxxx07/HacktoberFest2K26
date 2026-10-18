export function formatDate(date = new Date(), options = {}) {
  const instance = date instanceof Date ? date : new Date(date);
  const defaults = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  };
  return instance.toLocaleDateString("en-IN", { ...defaults, ...options });
}

export function formatTime(date = new Date(), options = {}) {
  const instance = date instanceof Date ? date : new Date(date);
  const defaults = {
    hour: "2-digit",
    minute: "2-digit",
  };
  return instance.toLocaleTimeString("en-IN", { ...defaults, ...options });
}

export function getTimeOfDay(date = new Date()) {
  const instance = date instanceof Date ? date : new Date(date);
  const hour = instance.getHours();

  if (hour >= 5 && hour < 12) {
    return "morning";
  }
  if (hour >= 12 && hour < 17) {
    return "afternoon";
  }
  return "evening";
}