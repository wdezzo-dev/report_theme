/* Service Pulse — decimal-day duration formatting.
   UMD: CommonJS for tests, window.Duration in the browser. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Duration = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function parts(value) {
    if (value === null || value === undefined || value === '') return null;
    var days = Number(value);
    if (!Number.isFinite(days)) return null;
    var negative = days < 0;
    var total = Math.abs(days);
    var wholeDays = Math.floor(total);
    var hoursFloat = (total - wholeDays) * 24;
    var wholeHours = Math.floor(hoursFloat);
    var minutes = Math.round((hoursFloat - wholeHours) * 60);
    if (minutes >= 60) { minutes -= 60; wholeHours += 1; }
    if (wholeHours >= 24) { wholeHours -= 24; wholeDays += 1; }
    return { days: wholeDays, hours: wholeHours, minutes: minutes, negative: negative };
  }

  function formatDays(value) {
    var result = parts(value);
    if (!result) return 'N/A';
    var segments = [];
    if (result.days) segments.push(result.days + (result.days === 1 ? ' Day' : ' Days'));
    if (result.hours) segments.push(result.hours + (result.hours === 1 ? ' hour' : ' hours'));
    if (result.minutes) segments.push(result.minutes + (result.minutes === 1 ? ' minute' : ' minutes'));
    if (!segments.length) segments.push('0 minutes');
    var text = segments.join(' and ');
    return result.negative ? '-' + text : text;
  }

  function compactDays(value) {
    var result = parts(value);
    if (!result) return 'N/A';
    var segments = [];
    if (result.days) segments.push(result.days + 'd');
    if (result.hours) segments.push(result.hours + 'h');
    if (result.minutes) segments.push(result.minutes + 'm');
    if (!segments.length) segments.push('0m');
    var text = segments.join(' ');
    return result.negative ? '-' + text : text;
  }

  function dashDays(value) {
    var result = parts(value);
    if (!result) return 'N/A';
    var text = result.days + 'D - ' + result.hours + 'H - ' + result.minutes + 'M';
    return result.negative ? '-' + text : text;
  }

  return { formatDays: formatDays, compactDays: compactDays, dashDays: dashDays };
});
